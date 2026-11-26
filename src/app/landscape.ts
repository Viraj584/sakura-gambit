// Layered ink silhouettes on a sunset wash. Coordinates share the lobby's print frame.
export function battlefieldLandscape() {
  function banner(x: number, y: number, scale: number, moon = false) {
    const lacquer = moon ? '#30334c' : '#922f29';
    return `<g transform="translate(${x} ${y}) scale(${scale})">
      <path d="M0 0v164M-5 4h47" stroke="#342c2a" stroke-width="3"/>
      <path d="M4 9Q20 5 37 9L39 101l-15 -6 -20 6Z" fill="${lacquer}" stroke="#b99a69"/>
      <path d="M9 16v74M32 16l1 73" stroke="#dec899" opacity=".55"/>
      <use href="#mon-${moon ? 'moon' : 'sun'}" x="9" y="28" width="24" height="24" color="#fff3d8"/>
    </g>`;
  }
  function tier(x: number, y: number, width: number) {
    return `<g transform="translate(${x} ${y}) scale(${width / 100})">
      <path d="M-42 0h84l-3 25h-78z" fill="#efd4a3"/>
      <path d="M-34 6h7v11h-7zm14 0h7v11h-7zm14 0h7v11h-7zm14 0h7v11H8zm14 0h7v11h-7z" fill="#3e3638"/>
      <path d="M-60 2Q-36 1 -18 -21h36Q37 0 60 -2l-7 9Q0 12 -53 8Z" fill="#262730"/>
      <path d="M-58 4Q0 11 57 1" fill="none" stroke="#cd9c62" stroke-width="1.5"/>
    </g>`;
  }
  return `<svg class="landscape" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#e5bd91"/><stop offset=".5" stop-color="#efd2a1"/><stop offset="1" stop-color="#c88968"/></linearGradient>
      <pattern id="print-grain" width="157" height="131" patternUnits="userSpaceOnUse">
        <filter id="print-noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".52 .84" numOctaves="2" stitchTiles="stitch"/></filter>
        <path d="M0 0h157v131H0z" filter="url(#print-noise)" opacity=".19"/>
      </pattern>
    </defs>
    <path fill="url(#sky)" d="M0 0h1200v720H0z"/>
    <circle cx="873" cy="264" r="151" fill="#ba392c"/>
    <g fill="#f5d9ae" opacity=".7"><path d="m585 178 176 -4 80 4 -51 2zm310 31 185 -4 120 2 -176 5zm-246 81 125 -4 66 3 -129 4z"/></g>
    <path d="m0 299 160 41 136 -97 155 103 143 -43 142 47 136 -90 43 13 96 -79 189 118v408H0Z" fill="#a58679"/>
    <path d="m0 371 243 -65 201 86 147 -31 65 6 136 -58 59 18 79 -37 74 14 106 -84 90 39v461H0Z" fill="#72666a"/>
    <path d="m0 395 148 -53 208 80 127 -47 145 35 109 -18 63 13 118 -83 42 18 156 -39 84 7v412H0Z" fill="#51505a"/>
    <path d="M0 463q273 -56 448 2t412 -28q203 -31 340 14v269H0Z" fill="#b79c81"/>
    <g transform="translate(865 370)">
      <path d="m-77 -4 151 -3 21 43 -198 6z" fill="#49444a"/>
      ${tier(0,-39,126)}${tier(2,-62,94)}${tier(2,-83,65)}${tier(2,-99,43)}
      <path d="m-10 -113 4 5h17l5 -6 -2 10h-23z" fill="#322d32"/>
      <path d="m-96 37 -45 6 -61 25 313 -5 67 -18 -74 -11z" fill="#60565a"/>
    </g>
    <path d="M0 533q240 -88 502 -24t484 -24l214 -34v269H0Z" fill="#78645d"/>
    ${[0,1,2,3,4,5].map(i => banner(646+i*42,456-i*3,.31,i>2)).join('')}
    <path d="M0 608q169 -95 435 -39t451 -14q165 -60 314 -50v215H0Z" fill="#463e40"/>
    <g fill="#292b32"><path d="m1017 464 21 -32 44 34 -9 -2 -32 -16 -17 16zm57 2 27 -37 56 41 -53 -23 -20 20z"/>
      <path d="m0 720 0 -86q236 -71 494 4t706 -78v160z"/></g>
    ${banner(1041,314,1.7,true)}${banner(1119,382,1.28,true)}${banner(623,423,1.04)}${banner(675,453,.72)}
    <g stroke="#24252b" stroke-width="4"><path d="m719 638 -17 -70m5 15 -10 -6m11 12 5 -10m280 28 28 -61m-5 14 11 -4m-13 11 -3 -11"/></g>
    <path d="M0 0h1200v720H0z" fill="url(#print-grain)"/>
  </svg>`;
}
