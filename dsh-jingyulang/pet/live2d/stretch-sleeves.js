// The standing arm cuts end in a point where the torso covers the shoulder.
// For an exposed arm, unwrap the original sleeve along its shoulder–wrist axis.
// [distance from shoulder, first opaque pixel, end of opaque span] in 2x pixels.
// The prince's cape is already whole and needs no alternate projection.
const SLEEVES = {
  suit: { width: 180, cuff: 576,
    l: [[100,-39,42],[276,-59,104],[416,-79,111],[514,-90,96],[560,-93,99],[580,-92,103],[584,-89,101],[592,-75,104],[604,-73,105]],
    r: [[100,-49,33],[272,-109,47],[316,-111,49],[414,-116,65],[512,-102,80],[548,-105,84],[580,-108,78],[588,-109,64],[604,-110,63]],
  },
  whiteshirt: { width: 174, cuff: 555,
    l: [[100,-24,83],[262,-48,96],[332,-75,102],[380,-93,101],[458,-110,98],[496,-108,98],[516,-98,101],[552,-69,102],[604,-70,107]],
    r: [[100,-89,25],[272,-103,49],[332,-108,71],[382,-106,88],[462,-104,104],[478,-104,102],[502,-105,91],[544,-108,61],[604,-112,63]],
  },
  bartender: { width: 170, cuff: 538,
    l: [[100,-34,72],[234,-51,105],[318,-66,107],[368,-84,108],[392,-95,134],[432,-110,138],[440,-111,137],[444,-112,132],[460,-111,116],[500,-97,119],[536,-73,101],[604,-72,96]],
    r: [[100,-72,29],[222,-102,43],[298,-105,53],[364,-107,71],[416,-134,91],[420,-134,93],[444,-107,100],[452,-103,102],[488,-99,96],[524,-130,75],[538,-117,65],[552,-106,65],[604,-103,65]],
  },
  shota: { width: 136, cuff: 612,
    l: [[100,-44,57],[146,-55,82],[288,-83,107],[296,-78,106],[312,-55,111],[328,-22,113],[352,-27,111],[358,-29,106],[432,-45,99],[512,-54,84],[604,-58,68]],
    r: [[100,-76,31],[182,-100,50],[294,-116,73],[300,-116,70],[310,-118,58],[324,-120,33],[336,-121,3],[368,-125,7],[444,-120,17],[604,-89,33]],
  },
  maleservant: { width: 170, cuff: 465,
    l: [[100,-63,63],[174,-85,87],[262,-129,114],[292,-140,125],[326,-148,125],[376,-145,124],[420,-129,122],[446,-110,119],[458,-95,115],[472,-71,110],[476,-68,108],[510,-68,94],[528,-68,93],[562,-107,97],[576,-115,99],[584,-119,96],[598,-112,90],[604,-104,89]],
    r: [[100,-71,53],[168,-93,68],[276,-125,114],[280,-129,115],[300,-134,119],[338,-131,123],[390,-130,114],[424,-128,98],[440,-128,85],[452,-123,73],[468,-118,48],[508,-101,49],[524,-99,49],[554,-103,83],[578,-105,77],[604,-94,70]],
  },
}

function surface(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// This only draws the supplied PNG. It can run from file:// without reading
// back canvas data. Cache the result for the lifetime of the loaded outfit.
export function sleeveMix(outfit, reach) {
  if (!SLEEVES[outfit]) return 0
  const u = Math.min(1, reach / .34)
  return u*u*(3 - 2*u)
}

export function stretchSleeve(rig, layer, image) {
  const fit = SLEEVES[rig.outfit]
  if (!fit) return null
  const side = layer.id.at(-1)
  const profile = fit[side]
  const [x, y] = rig.face['arm' + side.toUpperCase()]
  const [wx, wy] = rig.face['hand' + side.toUpperCase()]
  const angle = Math.atan2(x - wx, wy - y)
  const c = Math.cos(angle), s = Math.sin(angle)
  const cx = 192, top = 100
  const upright = surface(2 * cx, 850)
  const src = upright.getContext('2d', { willReadFrequently: true })
  if (!src) return null
  src.setTransform(c, -s, s, c, cx - c*x - s*y, top + s*x - c*y)
  src.drawImage(image, ...(image.layerBox || [0, 0, rig.canvas.width, rig.canvas.height]))

  const sleeve = surface(upright.width, upright.height)
  const dst = sleeve.getContext('2d', { willReadFrequently: true })
  if (!dst) return null
  const radius = fit.width / 2
  const band = profile.find(row => row[0] >= fit.cuff + 10) || profile.at(-1)
  const cuffCenter = (band[1] + band[2]) / 2
  const bare = rig.outfit === 'shota'
  let previous = -1

  function project(mix) {
    // Move the same edge continuously as the arm clears the torso. Once
    // exposed, the straight sleeve only needs the normal shoulder transform.
    if (mix === previous) return
    previous = mix
    dst.clearRect(0, 0, sleeve.width, sleeve.height)
    let i = 1
    for (let d = -radius; d < sleeve.height - top; d++) {
      // Start with a complete band of cloth for the exposed shoulder.
      const shoulder = Math.max(0, (fit.cuff - d) / (fit.cuff + radius))
      let pos = d + mix * (profile[0][0] + radius) * shoulder**2
      if (bare && d > 602) {
        if (d > 644) break
        pos += mix * (602 - pos)
      }
      while (i < profile.length - 1 && pos > profile[i][0]) i++
      const [d0, a0, b0] = profile[i - 1]
      const [d1, a1, b1] = profile[i]
      const t = Math.max(0, Math.min(1, (pos - d0) / (d1 - d0)))
      const a = a0 + t * (a1 - a0), b = b0 + t * (b1 - b0)
      const cap = d < 0 ? Math.sqrt(radius*radius - d*d) : radius
      // Preserve the original cuff detailing as one piece, without shifting
      // the button or straightening the scalloped edge.
      const trim = bare ? 0 : Math.max(0, Math.min(1, (d - fit.cuff + 28) / 38))
      const fitScale = (2 * cap / (b - a)) * (1 - trim) + trim
      const center = (a + b) / 2 * (1 - trim) + cuffCenter * trim
      const scale = 1 + (fitScale - 1) * mix
      const start = mix * (cx - (cx + center) * fitScale)
      if (scale > 0) dst.drawImage(upright, 0, top + pos, upright.width, 1,
        start, top + d, upright.width * scale, 1)
    }
  }
  return { sleeve, angle, cx, top, project }
}
