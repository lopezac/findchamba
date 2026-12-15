// Scalable empty-state illustration. All artwork stays local.
export function Landscape() {
  return (
    <svg viewBox="0 0 440 205" className="w-full max-w-[410px]" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#daf2ed" />
          <stop offset="1" stopColor="#f5fbf7" />
        </linearGradient>
        <linearGradient id="hill" x2=".8" y2="1">
          <stop stopColor="#70c3af" />
          <stop offset="1" stopColor="#379e8c" />
        </linearGradient>
        <path
          id="fir"
          d="M0 0 -6 15 -3 14 -10 26 -5 25 -14 39 -2 37 -2 45 2 45 2 37 14 39 5 25 10 26 3 14 6 15Z"
        />
        <path id="cloud" d="M0 0q3-8 12-7 4-14 20-9 7 1 9 10 10-2 12 6Z" />
        <clipPath id="island">
          <path d="M16 153Q37 133 59 134Q98 29 200 26Q318 0 386 127L425 159Q296 217 54 177Z" />
        </clipPath>
      </defs>
      <path d="M62 151a161 138 0 0 1 319 0" fill="url(#sky)" />
      <circle cx="155" cy="81" r="29" fill="#ffc868" />
      <circle cx="155" cy="81" r="34" stroke="#ffe2a2" strokeDasharray="2 6" />
      <use href="#cloud" x="81" y="79" fill="white" />
      <use href="#cloud" x="288" y="71" fill="white" />
      <use href="#cloud" x="46" y="101" fill="#e1f4ee" />
      <use href="#cloud" x="332" y="91" fill="#e1f4ee" />
      <g stroke="#287970" strokeLinecap="round" strokeWidth="1.8">
        <path d="M196 55q6 0 9 5 1-5 8-7M215 41q4 0 7 4 2-4 6-5M183 41q4 0 6 3 2-4 5-4" />
      </g>
      <path d="M268 65V20" stroke="#16554d" strokeWidth="3" strokeLinecap="round" />
      <path d="M269 21q10-6 19-2t17 1l-5 8 5 9q-9 3-19-1t-17 2Z" fill="#ff8958" />
      <g clipPath="url(#island)">
        <path
          d="M35 144 102 104Q123 92 148 112L193 78Q200 74 208 81L268 126 340 91 426 148V188H35Z"
          fill="#b3e3d8"
        />
        <path
          d="M91 156 177 96 215 115 259 65Q267 55 277 65L345 133 396 110 438 164 404 205H53Z"
          fill="#7bcbbb"
        />
        <path d="m268 61 7 3 73 69-81-4 15-15-14-15 9-10Z" fill="#56ad9f" />
        <path d="m238 89 21-24q8-10 18 0l25 25-18-6-8 8-12-11-13 10-2-6Z" fill="#fafffc" />
        <path d="M20 121Q112 88 228 150Q317 103 424 133V203H20" fill="url(#hill)" />
        <path d="M18 142Q88 112 196 158Q292 124 427 133V206H18Z" fill="#9fd9a6" />
        <path d="M232 141Q319 144 254 158T260 198H185Q170 168 233 157T232 141Z" fill="#fff3ce" />
        <path d="M0 147Q74 108 189 189L26 198M265 197Q308 134 440 132V206" fill="#238675" />
        <path d="M0 146Q111 142 181 199H0M265 206Q359 131 445 155V206" fill="#11685f" />
      </g>
      <g fill="#125d56">
        <use href="#fir" transform="translate(77 93) scale(1.6)" />
        <use href="#fir" transform="translate(47 125) scale(.88)" />
        <use href="#fir" transform="translate(364 104) scale(1.42)" />
        <use href="#fir" transform="translate(388 128) scale(.86)" />
      </g>
      <g fill="#258874">
        <use href="#fir" transform="translate(107 118) scale(1.2)" />
        <use href="#fir" transform="translate(332 117) scale(1.05)" />
        <use href="#fir" transform="translate(134 143) scale(.65)" />
      </g>
      <path
        d="m108 168 1 5m-15-11-1 4m228 5-2 4m25-13-2 5"
        stroke="#f7d069"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}
