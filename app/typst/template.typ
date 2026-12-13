// Text and formatting are data. Only preview pages carry field hit regions.
#let preview = sys.inputs.at("preview") == "1"
#let mark(id, body, url: "") = {
  if preview { link("https://field.invalid/" + id, body) }
  else if url != "" { link(url, body) }
  else { body }
}
#let resume(d, s) = {
  let u = s.density * 1pt
  let body-font = (s.latin, s.body, "Source Han Serif")
  let bold-font = (s.latin, s.heading, "Source Han Serif")
  let ink = rgb(s.ink)
  let blue = rgb(s.accent)
  let headline = rgb(s.headingColor)
  let body-size = s.bodySize * u
  let p = d.profile
  set page(paper: "a4", margin: (x: s.marginX * 1mm, y: s.marginY * 1mm))
  set document(title: p.name + "的简历", author: p.name)
  set text(font: body-font, size: body-size, fill: ink, lang: "zh", top-edge: 0.8em, bottom-edge: -0.2em)
  set par(leading: s.leading * u, spacing: 0pt, justify: false, linebreaks: "optimized")
  show link: it => it

  let rich(id, pieces) = {
    for part in pieces {
      let styled(t) = if part.at("b", default: false) { text(font: bold-font, weight: "bold", t) } else {text(t)}
      let value = if part.at("i",default:false) {
        // Bundled fonts lack italic faces. Keep slanted text selectable and allow line wrapping.
        for run in part.t.matches(regex("[A-Za-z0-9]{1,20}|(?s:.)")) {
          if run.text==" " {h(0.25em)}
          else if run.text=="\n" {linebreak()}
          else {box(skew(ax:-12deg,origin:bottom+left,styled(run.text)))}
        }
      } else {styled(part.t)}
      if part.at("u", default: false) { value = underline(value) }
      let url = part.at("url",default:"")
      if url != "" { value = text(fill: blue, value) }
      mark(id, value, url: url)
    }
  }
  let title(id, value, color: headline) = text(font: bold-font, fill: color, weight: "bold", size: s.entrySize * u, mark(id, value))
  let section(sec) = block(sticky: true, above: s.sectionGap * u, below: 5 * u, breakable: false)[
    #text(font: bold-font, size: s.sectionSize * u, fill: headline, weight: "bold", mark(sec.id+".title", sec.title))
    #v(1.5 * u)
    #line(length: 100%, stroke: 0.4pt + rgb(s.rule))
  ]
  let tag(id, item) = box(fill: rgb(item.colors.at("tag",default:s.tag)), radius: 1.5 * u, height: body-size + 2.5 * u,
    baseline: (at: bottom, shift: 2.5 * u), inset: (x: 3 * u, y: 0pt))[
    #align(center + horizon)[
      #text(font: body-font, weight: "bold", top-edge: "bounds", bottom-edge: "bounds",
        fill: rgb(item.colors.at("tagText",default:s.tagText)), mark(id,item.label))
    ]
  ]
  let new-page(item) = if item.at("pageBreak",default:false) { pagebreak(weak:true) }
  let rows(items, bullet: false, extra: 0) = {
    for row in items {
      new-page(row)
      let id = row.id + ".text"
      let content = rich(id, row.runs)
      if "tail" in row { content += box(rich(id,row.tail)) }
      if row.at("bullet",default:bullet) {
        block(below: (s.bulletGap + extra) * u, breakable: row.long)[
          #grid(columns: (6 * u, 1fr), column-gutter: 2 * u, mark(id, "•"), content)
        ]
      } else {
        block(below: s.paragraph * u, breakable: row.long, content)
      }
    }
  }
  let education(item) = {
    let id = item.id+"."
    let c=item.palette
    set text(fill:rgb(c.at("meta",default:s.ink)))
    block(above: 3 * u, below: 2.5 * u, breakable: false, fill: if "bg" in c {rgb(c.bg)} else {none}, radius:2*u)[
      #grid(columns: (1fr,auto),column-gutter: 8*u,
        [#title(id+"school",item.school,color:rgb(c.at("title",default:s.headingColor)))#h(0.5em)#for label in item.tags {
          tag(id+"tags",label)
          h(0.35em)
        }#h(0.15em)#rich(id+"detail",item.detail)],
        mark(id+"date",item.date))
      #if item.honors.len()>0 {
        v(3 * u)
        for (i,award) in item.honors.enumerate() {
          if i>0 { [、]; h(0pt,weak:true) }
          let piece=rich(id+"honors",award)
          if award.map(a=>a.t).join().clusters().len()<=30 { box(piece) } else { piece }
        }
      }
    ]
  }
  let company(item) = {
    let logo = item.at("logo",default:"")
    let id = item.id+"."
    let c=item.palette
    set text(fill:rgb(c.at("meta",default:s.ink)))
    block(width: 100%, fill: rgb(c.at("bg",default:s.card)), radius: 3*u, sticky: item.projects.len()>0 or item.bullets.len()>0 or item.summary.len()>0,
      inset: (x: 8.5*u,y:0pt), above: 3*u, below: 5*u,breakable:false)[
      #grid(columns: if logo!="" { ((item.logoWidth+1)*u,1fr) } else { (1fr,) },column-gutter:8.5*u,
        ..if logo!="" { (grid.cell(align:center+horizon)[
          #mark(id+"logo", image(logo,width:item.logoWidth*u,height:calc.min(32,item.logoWidth*0.38+3)*u,fit:"contain"))
        ],) } else { () },
        grid.cell(align:left+horizon,inset:(y:4*u))[
          #stack(spacing: 2*u,
            title(id+"title",item.title,color:rgb(c.at("title",default:s.headingColor))),
            ..if item.meta.len()>0 { (item.meta.map(m=>mark(id+m.k,m.t)).join([ ｜ ]),) } else { () }
          )
        ])
    ]
  }
  let entry(item, nested:false) = {
    let id=item.id+"."
    block(above:if nested {calc.max(0,s.itemGap - 1)*u} else {3*u}, below: (if nested {s.paragraph} else {calc.max(0,s.paragraph - 1.5)})*u, sticky: item.summary.len()+item.bullets.len()>0,breakable:false)[
      #grid(columns:(1fr,auto),column-gutter:8*u,title(id+"title",item.title),mark(id+"date",item.date))
    ]
    rows(item.summary)
    rows(item.bullets,bullet:true,extra:if nested {0} else {2.5})
  }

  let has-photo = "photo" in p
  let photo-h = p.photoHeight*u
  let photo-w = photo-h * 43 / 55
  if has-photo {
    place(top + (if p.photoSide=="left" {left} else {right}),
      mark("profile.photo",box(width:photo-w,height:photo-h,clip:true,
        radius:if p.rounded {5*u} else {0pt},image(p.photo,width:photo-w,height:photo-h,fit:"contain",alt:"证件照"))))
  }
  let header = align(center,block(width:if has-photo {100% - 2*photo-w - 10pt} else {100%})[
    #align(center)[
      #text(font:bold-font,size:s.nameSize*u,weight:"bold",fill:headline,mark("profile.name",p.name))
      #if p.subtitle!="" {v(4*u);mark("profile.subtitle",p.subtitle)}
      #if p.contacts.len()>0 {
        v(4*u)
        text(font:(s.contact,s.heading,"Source Han Serif"),weight:500,fill:blue)[
          #for (i,m) in p.contacts.enumerate() {
            if i>0 {h(1.467em)}
            let contact=mark("profile."+m.key,[
              #box(width:9*u,height:9*u,baseline:1.8*u)[
                #image(bytes(read("/resume/assets/icons/"+m.icon+".svg").replace("currentColor",blue.to-hex())),format:"svg",width:9*u,height:9*u)
              ]
              #h(2.5*u)
              #m.label
            ],url:m.url)
            if m.label.clusters().len()<=35 {box(contact)} else {contact}
          }
        ]
      }
    ]
  ])
  if has-photo {
    context {
      let w=210mm - 2*s.marginX*1mm
      block(width:w,height:calc.max(photo-h - calc.min(s.sectionGap,10)*u,measure(header,width:w).height),header)
    }
  } else {header}

  for sec in d.sections {
    new-page(sec)
    section(sec)
    if sec.kind in ("skills","list") {
      rows(sec.items,bullet:true,extra:2.5)
    } else {
      for (i,item) in sec.items.enumerate() {
        if i>0 {
          new-page(item)
          if sec.kind!="education" and not item.at("pageBreak",default:false) {v(s.itemGap*u)}
        }
        if sec.kind=="education" {education(item)}
        else if sec.kind=="experience" {
          company(item)
          rows(item.summary)
          rows(item.bullets,bullet:true)
          for pr in item.projects {
            new-page(pr)
            entry(pr,nested:true)
          }
        } else {entry(item)}
      }
    }
  }
}
