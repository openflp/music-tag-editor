// essentia-wasm.es.js сам решает, что он в Node, если видит process.versions.node.
// В module worker нет importScripts, поэтому без правки грузится ветка Node и require('fs').
const WORKER_DETECT = 'ENVIRONMENT_IS_WORKER=typeof importScripts==="function"'
const NODE_DETECT = 'ENVIRONMENT_IS_NODE=typeof process==="object"&&typeof process.versions==="object"&&typeof process.versions.node==="string"'

// Embind (glue-код essentia) собирает функции из строк через new Function, а CSP сборки
// это запрещает. Меняем их на замыкания с тем же поведением, чтобы не включать 'unsafe-eval'.
const EMBIND_REPLACEMENTS: Record<string, { params: number; source: string }> = {
  createNamedFunction: {
    params: 2,
    source: `function createNamedFunction(name,body){name=makeLegalFunctionName(name);return{[name]:function(){return body.apply(this,arguments)}}[name]}`
  },
  craftInvokerFunction: {
    params: 5,
    source: `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){
var argCount=argTypes.length;
if(argCount<2)throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!");
var isMethod=argTypes[1]!==null&&classType!==null;
var needsStack=argTypes.slice(1).some(function(t){return t!==null&&t.destructorFunction===undefined});
var returns=argTypes[0].name!=="void";
return function(){
if(arguments.length!==argCount-2)throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+(argCount-2)+" args!");
var destructors=needsStack?[]:null;
var wired=[];
if(isMethod)wired.push(argTypes[1].toWireType(destructors,this));
for(var i=0;i<argCount-2;++i)wired.push(argTypes[i+2].toWireType(destructors,arguments[i]));
var rv=cppInvokerFunc.apply(null,[cppTargetFunc].concat(wired));
if(needsStack)runDestructors(destructors);
else for(var j=isMethod?1:2;j<argCount;++j){var dtor=argTypes[j].destructorFunction;if(dtor!==null)dtor(wired[j-(isMethod?1:2)])}
if(returns)return argTypes[0].fromWireType(rv)
}}`
  },
  embind__requireFunction: {
    params: 2,
    source: `function embind__requireFunction(signature,rawFunction){
signature=readLatin1String(signature);
var dynCall=Module["dynCall_"+signature];
var argCount=signature.length-1;
return function(){
var args=[rawFunction];
for(var i=0;i<argCount;++i)args.push(arguments[i]);
return dynCall.apply(null,args)
}}`
  },
  craftEmvalAllocator: {
    params: 1,
    source: `function craftEmvalAllocator(argCount){
return function(constructor,argTypes,args){
var values=[];
for(var i=0;i<argCount;++i){var type=requireRegisteredType(Module["HEAP32"][(argTypes>>>2)+i],"parameter "+i);values.push(type.readValueFromPointer(args));args+=type["argPackAdvance"]}
return __emval_register(Reflect.construct(constructor,values))
}}`
  },
  __emval_get_method_caller: {
    params: 2,
    source: `function __emval_get_method_caller(argCount,argTypes){
var types=__emval_lookupTypes(argCount,argTypes);
var retType=types[0];
return __emval_addMethodCaller(function(handle,name,destructors,args){
var values=[];var offset=0;
for(var i=1;i<argCount;++i){values.push(types[i].readValueFromPointer(args+offset));offset+=types[i].argPackAdvance}
var rv=handle[name].apply(handle,values);
for(var j=1;j<argCount;++j){if(types[j].deleteObject)types[j].deleteObject(values[j-1])}
if(!retType.isVoid)return retType.toWireType(destructors,rv)
})}`
  }
}

/** Позиция за закрывающей скобкой тела функции; скобки в строках и комментариях не считаются. */
function functionEnd(code: string, from: number): number {
  const skip = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[{}]/g
  skip.lastIndex = from
  let depth = 0
  for (let match = skip.exec(code); match; match = skip.exec(code)) {
    if (match[0] === '{') depth += 1
    else if (match[0] === '}' && --depth === 0) return skip.lastIndex
  }
  throw new Error('Не найден конец функции в WASM-модуле essentia')
}

export function removeDynamicCode(code: string): string {
  let next = code
  for (const [name, { params, source }] of Object.entries(EMBIND_REPLACEMENTS)) {
    const found = new RegExp(`function ${name}\\(([^)]*)\\)`).exec(next)
    if (!found) continue
    if (found[1].split(',').length !== params) throw new Error(`Сигнатура ${name} в essentia.js изменилась`)
    next = next.slice(0, found.index) + source + next.slice(functionEnd(next, found.index))
  }
  const left = /new Function\b|new_\(Function\b|\beval\(/.exec(next)
  if (left) throw new Error(`В essentia остался запуск строк как кода: ${next.slice(Math.max(0, left.index - 200), left.index + 100)}`)
  return next
}

export function browserEssentiaWasm(code: string): string {
  if (!code.includes(WORKER_DETECT) || !code.includes(NODE_DETECT)) {
    throw new Error('Сборка essentia.js изменилась: воркер не сможет загрузить WASM')
  }
  const next = code
    .replaceAll(WORKER_DETECT, 'ENVIRONMENT_IS_WORKER=typeof WorkerGlobalScope!=="undefined"')
    .replaceAll(NODE_DETECT, 'ENVIRONMENT_IS_NODE=false')
    .replaceAll('require("path")', '(null)')
    .replaceAll('require("fs")', '(null)')
    .replaceAll('require("crypto")', '(null)')
  if (next.includes('require(')) throw new Error('В WASM-модуле essentia остался require')
  return removeDynamicCode(next)
}
