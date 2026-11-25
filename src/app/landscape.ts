// A deterministic woodblock landscape. All artwork is generated locally.
export function shrineLandscape() {
  let seed = 742;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const range = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i) => draw(i)).join('');
  function ridge(base: number, amplitude: number, fill: string, phase: number) {
    const points = range(121, i => {
      const y = base + amplitude * (Math.sin(i * .13 + phase) + .31 * Math.cos(i * .39) + random() * .19);
      return (i * 10) + ',' + y.toFixed(1) + ' ';
    });
    return '<polygon points="0,720 ' + points + '1200,720" fill="' + fill + '"/>';
  }
  function blossoms(x: number, y: number, spread: number, count: number) {
    return range(count, () => {
      const angle = random() * Math.PI * 2, radius = Math.sqrt(random());
      const px = x + Math.cos(angle)*spread*radius, py = y + Math.sin(angle)*spread*.42*radius;
      return '<use href="#flower" transform="translate('+px+' '+py+') rotate('+random()*180+') scale('+(.27+random()*.7)+')" fill="'+['#e89caa','#f5c0bd','#b85e80','#8f4f70'][Math.floor(random()*4)]+'"/>';
    });
  }
  const trees = range(120, i => {
    const x = i*11, y = 466 + 17*Math.sin(i*.14);
    return '<use href="#pine" transform="translate('+x+' '+y+') scale('+(.18+random()*.45)+')"/>';
  });
  return `<svg class="landscape" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x2=".28" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#302749"/><stop offset=".44" stop-color="#a16788"/><stop offset=".72" stop-color="#eaa08c"/><stop offset="1" stop-color="#e4b29c"/></linearGradient>
    <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff1c4"/><stop offset="1" stop-color="#efae85"/></linearGradient>
    <linearGradient id="water" x2="0" y2="1"><stop stop-color="#b7889b"/><stop offset="1" stop-color="#41364d"/></linearGradient>
    <g id="flower"><path d="M0 0C-8 -9 -2 -12 0 -7C4 -12 8 -8 0 0M0 0C7 -8 13 -4 7 -1C13 1 11 7 0 0M0 0C10 3 8 10 4 6C4 13 -3 12 0 0M0 0C0 10 -7 12 -6 6C-12 9 -13 2 0 0M0 0C-10 3 -14 -3 -8 -4C-12 -9 -5 -11 0 0"/><circle r="1.6" fill="#f8ce96"/></g>
    <path id="pine" d="M0 0l-4 -8 -14 2 6 -8 -10 1 13 -14 -7 1 10 -11 -4 0 10 -21 8 20 -3 0 10 12 -6 -1 12 14 -9 -2 7 10 -14 -3 -1 8z" fill="#54415d"/>
  </defs>
  <path d="M0 0H1200V720H0z" fill="url(#sky)"/>
  <circle cx="860" cy="278" r="144" fill="none" stroke="#f7c6aa" opacity=".28"/>
  <circle cx="860" cy="278" r="132" fill="url(#sun)"/>
  ${range(44, () => '<path d="M'+random()*1200+' '+(210+random()*150)+'h'+(12+random()*170)+'" stroke="#e6b0ac" opacity=".34" stroke-width="'+(1+random()*3)+'"/>')}
  ${ridge(356,30,'#aa8294',2)}${ridge(390,38,'#906f8a',-.2)}${ridge(422,39,'#715b79',1.1)}${trees}${ridge(465,21,'#55445f',2.6)}
  <path d="M0 486Q400 460 700 481T1200 474V720H0Z" fill="url(#water)"/>
  ${range(200, () => '<path d="M'+random()*1200+' '+(488+random()*225)+'h'+(4+random()*67)+'" stroke="#e8b7ad" opacity="'+(.08+random()*.32)+'"/>')}
  <g transform="translate(856 270) rotate(-3)" fill="#542e44">
    <path d="M-140 -15Q0 9 141 -15L134 -1Q0 24 -133 -1Z" fill="#362636"/>
    <path d="M-128 0Q0 20 129 0L122 12Q0 32 -122 12Z" fill="#aa5d64"/>
    <path d="M-88 14l18 1 -6 199 -20 1zM69 15l18 -1 8 202 -20 -2z"/>
    <path d="M-108 51Q0 61 107 49l-1 12Q0 74 -107 64z" fill="#864753"/>
    <path d="M-10 22h20v35h-20z" fill="#674050"/><path d="M-6 27h12v23H-6z" fill="#c7996f"/>
  </g>
  <path d="M525 504l187 -20 87 -8 69 3 52 -5 51 11 47 8 -184 9 -129 -4z" fill="#504054"/>
  ${ridge(670,42,'#362d42',1.4)}
  <g fill="#302638"><path d="M1210 -25L1184 46 1106 76 1051 110 972 129 932 160 897 167 928 150 963 119 1032 94 1081 60 1128 36 1155 -12Z"/>
  <path d="M1096 74l-33 -21 -67 -7 -38 -23 43 17 58 5 60 15zM1046 108l-18 40 -60 34 51 -39 9 -32zM1170 47l-13 87 -45 61 35 -67 6 -75z"/></g>
  ${blossoms(1010,44,100,112)}${blossoms(1160,33,116,185)}${blossoms(977,128,80,89)}${blossoms(1118,179,50,55)}
  ${range(28, () => '<ellipse cx="0" cy="0" rx="3.8" ry="1.5" fill="#f7bdc6" transform="translate('+(520+random()*700)+' '+(32+random()*530)+') rotate(-37)"/>')}
  </svg>`;
}
