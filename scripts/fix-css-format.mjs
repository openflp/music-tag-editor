import postcss from "postcss"
import fs from "fs"

const path = "src/renderer/src/app/styles.css"
const root = postcss.parse(fs.readFileSync(path, "utf8"))
const rules = root.nodes.filter((node) => node.type === "rule")
const groups = new Map()

for (const rule of rules) {
  if (!groups.has(rule.selector)) groups.set(rule.selector, [])
  groups.get(rule.selector).push(rule)
}

function expand(rule) {
  for (const node of rule.nodes ?? []) {
    if (node.type !== "decl" && node.type !== "comment") continue
    if (!(node.raws.before ?? "").includes("\n")) node.raws.before = "\n  "
  }
  if (!(rule.raws.after ?? "").includes("\n")) rule.raws.after = "\n"
}

let removed = 0
for (const list of groups.values()) {
  if (list.length < 2) continue
  const first = list[0]
  expand(first)
  for (let i = 1; i < list.length; i++) {
    const current = list[i]
    for (const node of [...(current.nodes ?? [])]) {
      if (node.type === "decl") {
        for (const previous of first.nodes ?? []) {
          if (previous.type === "decl" && previous.prop === node.prop) previous.remove()
        }
      }
      if (node.type === "decl" || node.type === "comment") node.raws.before = "\n  "
      first.append(node)
    }
    current.remove()
    removed++
  }
}

fs.writeFileSync(path, root.toString())
console.log("removed duplicate rules", removed)
