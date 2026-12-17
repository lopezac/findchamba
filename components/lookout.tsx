/** The illustration is local, including on a first visit without a connection. */
export function Lookout() {
  return (
    <svg className="lookout" aria-hidden viewBox="0 0 280 160" fill="none">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#81dcb3" stopOpacity=".26" />
          <stop offset="1" stopColor="#b5e6d1" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="glass" x2="1" y2=".75">
          <stop stopColor="#a7f3cf" />
          <stop offset="1" stopColor="#46ab90" />
        </linearGradient>
      </defs>
      <circle cx="138" cy="85" r="78" fill="url(#sky)" />
      <g strokeLinecap="round" strokeLinejoin="round">
        <g stroke="#64af92" strokeWidth="1.4">
          <path d="M26 87h31m-20-6h30m150 10h33m-16 6h6M85 38h6m-3-3v6M46 53h6m-3-3v6M220 58h8m-4-4v8" />
          <circle cx="74" cy="66" r="2" />
          <circle cx="204" cy="16" r="1.6" />
        </g>
        <path d="M36 137Q68 93 110 116T182 109T248 137" fill="#b0e1cb" />
        <path d="M49 137Q88 105 144 122T224 122L255 137" fill="#80caab" />
        <path d="M49 138Q99 116 149 131Q202 115 238 138" fill="#429577" />
        <path d="M19 138h241m-199 7h18m12 0h70m50 2h11" stroke="#338868" strokeWidth="1.8" />
        <g stroke="#114e40" strokeWidth="2.3">
          <path d="m128 72-30 65h8l27-54 28 54h8l-31-65z" fill="#f5b648" />
          <path d="M130 81h6v53h-6z" fill="#de933a" />
          <path d="M114 105h38m-45 12 7 3m39 0 6-3" />
          <g transform="rotate(-26 132 66)">
            <rect x="71" y="59" width="41" height="14" rx="4" fill="#f1b544" />
            <rect x="68" y="55" width="10" height="22" rx="3" fill="#24745d" />
            <rect x="89" y="53" width="47" height="26" rx="5" fill="#fff7e2" />
            <path d="M114 48h68v36h-68a4 4 0 0 1-4-4V52a4 4 0 0 1 4-4Z" fill="#228461" />
            <path d="M115 56h54" stroke="#80d5ac" strokeWidth="5" />
            <path d="M111 78h66" stroke="#146049" strokeWidth="5" />
            <rect x="165" y="43" width="18" height="46" rx="5" fill="#ffd47d" />
            <ellipse cx="182" cy="66" rx="10" ry="23" fill="#164e41" />
            <ellipse cx="184" cy="66" rx="7.2" ry="19" fill="url(#glass)" strokeWidth="1.3" />
            <path d="M183 54q-4 6-2 15" stroke="#fff" strokeWidth="2" />
          </g>
          <circle cx="133" cy="81" r="10" fill="#fff4d5" />
          <circle cx="133" cy="81" r="4" fill="#155540" />
          <path
            d="m216 21 3 9 8 3-8 3-3 9-3-9-8-3 8-3Z"
            fill="#ffc559"
            stroke="#d69727"
            strokeWidth="1.4"
          />
          <path
            d="M65 137q-1-21-14-22-2 14 14 22Zm1-1q0-28 11-28 5 12-11 28Zm131 0q-1-19 13-23 5 9-13 23Zm-1 1q-17-12-11-18 10 1 11 18Z"
            fill="#308a69"
            strokeWidth="1.7"
          />
        </g>
      </g>
    </svg>
  )
}
