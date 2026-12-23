// SPDX-License-Identifier: MIT
// Run typst compile --ignore-system-fonts --font-path fonts mail.typ mail-typst.pdf
#set document(date: none)
#let data = json("data.json")
#let a4 = data.stock == "a4"
#let paper-w = if a4 { 210mm } else { 8.5in }
#let paper-h = if a4 { 297mm } else { 11in }
#let width = if a4 { 63.5mm } else { 2.625in }
#let pitch = if a4 { 66mm } else { 2.75in }
#let height = if a4 { 38.1mm } else { 1in }
#let rows = if a4 { 7 } else { 10 }
#let count = 3 * rows
#let x-origin = (paper-w - 2*pitch - width)/2 + data.x*1mm
#let y-origin = (paper-h - rows*height)/2 + data.y*1mm
#let ruled = data.style == "editorial"
#let inset = if ruled { 17pt } else { 10pt }
#set page(width: paper-w, height: paper-h, margin: 0pt)
#set text(font: "Inter", fill: rgb("#192427"), top-edge: 0.82em, bottom-edge: -0.18em, fallback: false)
#let label(addr, slot) = {
  let x = x-origin + calc.rem(slot, 3)*pitch
  let spacing = calc.min(13.5pt, (height - 15pt)/addr.len())
  let gap = if data.style == "plain" { 0pt } else { 1.5pt }
  let length = addr.len()*spacing + gap
  let y = y-origin + calc.floor(slot/3)*height + (height - length)/2
  if ruled {
    place(top + left, dx: x + 9pt, dy: y + 1pt,
      rect(width: 1.8pt, height: length - 3pt, fill: rgb("#c25431")))
  }
  for (i, line) in addr.enumerate() {
    let special = i == 0 and data.style != "plain"
    let size = if special { calc.min(12pt, spacing*0.99) } else { calc.min(10pt, spacing*0.86) }
    let face = if special { "DM Serif Display" } else { "Inter" }
    let ink = if special and ruled { rgb("#164c42") } else { rgb("#192427") }
    let item(s) = box(text(font: face, size: s, fill: ink, line))
    place(top + left, dx: x + inset, dy: y + spacing*i + if i == 0 { 0pt } else { gap }, context {
      let fitted = calc.min(size, size * ((width - inset - 12pt) / measure(item(size)).width))
      assert(fitted >= 8pt, message: "Line too wide. Shorten the address.")
      item(fitted)
    })
  }
}
#assert(("a4", "letter").contains(data.stock))
#assert(("editorial", "classic", "plain").contains(data.style))
#assert(calc.abs(data.x) <= 2 and calc.abs(data.y) <= 2)
#assert(data.addresses.len() > 0 and data.addresses.len() * data.copies <= 400)
#assert(data.start >= 1 and data.start <= count)
#assert(data.copies >= 1 and data.copies <= count)
#let n = data.start - 1
#for addr in data.addresses {
  assert(addr.len() > 0 and addr.len() <= (if a4 { 7 } else { 5 }))
  for copy in range(data.copies) {
    let slot = calc.rem(n, count)
    if n > 0 and slot == 0 { pagebreak() }
    label(addr, slot)
    n += 1
  }
}
