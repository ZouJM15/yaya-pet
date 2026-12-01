/**
 * Unified Live2D-style Multi-Layer Chibi Mephisto (梅菲斯特) Rig
 * Every single mood & interaction drives the SAME unified body, feet, wings, and expression layers
 * with smooth 60fps physics & spring CSS transitions — zero jarring image swaps!
 *
 * Layer Stack (back to front):
 *  1. Desk Mat
 *  2. Back Aura Layer (Animated Cartoon Fire Aura for Angry mode)
 *  3. Seated/Lifted Lower Body (Independent Feet Layer + Clean Wingless Full Torso + Sleep Blanket)
 *  4. Left Mouse + 65% Mechanical Keyboard
 *  5. Unified Animated Wings Layer (Left & Right Feathered Wings + Wing-Attached Wine Glass & Reject Sign)
 *  6. Official Head + Fluffy White Ruff Collar (ON TOP of wing roots!) + Independent Expression Layer
 *  7. Two Hugging Hands (slide in seamlessly when long-pressing & lifting Mephisto)
 */
export function createMephistoSVG(): string {
  return `
  <svg
    id="mephisto-svg"
    class="mephisto-svg mood-normal theme-obsidian"
    viewBox="0 -32 460 404"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="梅菲斯特桌面小乌鸦"
  >
    <defs>
      <linearGradient id="rubyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff5e78" />
        <stop offset="50%" stop-color="#d61834" />
        <stop offset="100%" stop-color="#7a0719" />
      </linearGradient>

      <linearGradient id="fireOuterGrad" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#ff331a" />
        <stop offset="55%" stop-color="#ff6e1a" />
        <stop offset="100%" stop-color="#ffc12e" />
      </linearGradient>

      <linearGradient id="fireInnerGrad" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#ff7e1a" />
        <stop offset="60%" stop-color="#ffd542" />
        <stop offset="100%" stop-color="#fff6c2" />
      </linearGradient>

      <radialGradient id="crimsonIris" cx="45%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#c92a3b" />
        <stop offset="68%" stop-color="#871824" />
        <stop offset="100%" stop-color="#4f0b13" />
      </radialGradient>

      <pattern id="plaidPattern" width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="#d9eefc" />
        <path d="M0 8 H16 M8 0 V16" stroke="#8abde8" stroke-width="2.5" opacity="0.65" />
      </pattern>

      <!-- Dynamically animated clip rect: clips lower belly/feet behind keyboard when seated, opens smoothly when lifted -->
      <clipPath id="lower-body-clip">
        <rect id="lower-body-clip-rect" x="-60" y="-80" width="580" height="314" />
      </clipPath>

      <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#0b0b10" flood-opacity="0.35" />
      </filter>

      <filter id="wingShadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#0b0b10" flood-opacity="0.28" />
      </filter>

      <filter id="redGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="2.6" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>

    <!-- ===================== 1. DESK MAT / BASE ===================== -->
    <g class="desk-layer" filter="url(#softShadow)">
      <ellipse class="desk-mat-obsidian" cx="230" cy="292" rx="216" ry="56" fill="#1e1e26" stroke="#363646" stroke-width="3" />
      <ellipse class="desk-mat-obsidian" cx="230" cy="292" rx="204" ry="47" fill="none" stroke="#a61e32" stroke-width="1.5" stroke-dasharray="6 5" opacity="0.55" />

      <ellipse class="desk-mat-wood" cx="230" cy="292" rx="216" ry="56" fill="#d6a360" stroke="#7c5326" stroke-width="3.5" />
      <ellipse class="desk-mat-wood" cx="230" cy="292" rx="204" ry="47" fill="#e5b97d" opacity="0.6" />
    </g>

    <!-- ===================== 2. BACK AURA LAYER (INDEPENDENT ANIMATED FIRE AURA) ===================== -->
    <g class="rig-transform-sync" clip-path="url(#lower-body-clip)">
      <g class="mephisto-breathe">
        <g class="layer-fire-aura">
          <g class="fire-flicker">
            <path
              d="M144 252
                 C112 220, 108 164, 138 128
                 C128 102, 144 68, 174 52
                 C178 22, 214 2, 254 -6
                 C294 2, 330 22, 334 52
                 C364 68, 380 102, 370 128
                 C400 164, 396 220, 364 252 Z"
              fill="url(#fireOuterGrad)"
              stroke="#cf220e"
              stroke-width="3.5"
              stroke-linejoin="round"
            />
            <path
              d="M164 250
                 C138 220, 138 172, 162 140
                 C158 116, 172 86, 198 70
                 C206 44, 232 26, 254 18
                 C276 26, 302 44, 310 70
                 C336 86, 350 116, 346 140
                 C370 172, 370 220, 344 250 Z"
              fill="url(#fireInnerGrad)"
            />
            <!-- Floating flame tongues -->
            <path class="ember-1" d="M126 116 C118 104, 126 90, 132 98 C136 104, 132 114, 126 116 Z" fill="#ff5514" stroke="#cf220e" stroke-width="2" />
            <path class="ember-2" d="M376 108 C384 96, 376 82, 370 90 C366 96, 370 106, 376 108 Z" fill="#ff5514" stroke="#cf220e" stroke-width="2" />
            <path class="ember-3" d="M342 36 C352 24, 344 10, 336 18 C332 24, 336 34, 342 36 Z" fill="#ff7a18" stroke="#cf220e" stroke-width="2" />
          </g>
        </g>
      </g>
    </g>

    <!-- ===================== 3. INDEPENDENT FEET + WINGLESS FULL TORSO LAYER ===================== -->
    <g class="rig-transform-sync" clip-path="url(#lower-body-clip)">
      <g class="mephisto-breathe">
        <g class="mephisto-squish">
          <!-- INDEPENDENT FEET LAYER (脚丫子独立图层 — revealed & kicking when lifted!) -->
          <g id="mephisto-feet" class="mephisto-feet">
            <!-- Left foot -->
            <g class="foot-left">
              <path d="M222 238 L220 262" stroke="#3d3d42" stroke-width="6.5" stroke-linecap="round" />
              <path d="M220 262 L205 269 M220 262 L218 274 M220 262 L233 269" stroke="#3d3d42" stroke-width="5.5" stroke-linecap="round" />
            </g>
            <!-- Right foot -->
            <g class="foot-right">
              <path d="M286 238 L288 262" stroke="#3d3d42" stroke-width="6.5" stroke-linecap="round" />
              <path d="M288 262 L275 269 M288 262 L290 274 M288 262 L303 269" stroke="#3d3d42" stroke-width="5.5" stroke-linecap="round" />
            </g>
          </g>

          <!-- Clean Wingless Plump Full-Body Torso -->
          <path
            class="wingless-torso"
            d="M178 158 C166 200, 178 248, 254 250 C330 248, 342 200, 330 158 Z"
            fill="#636366"
            stroke="#3d3d42"
            stroke-width="4.4"
            stroke-linejoin="round"
          />

          <!-- Sleep Blanket (smoothly slides up & fades in during sleep mood) -->
          <g class="layer-blanket">
            <path
              d="M152 184 C194 166, 314 166, 356 184 L362 246 L146 246 Z"
              fill="url(#plaidPattern)"
              stroke="#3d3d42"
              stroke-width="4"
              stroke-linejoin="round"
            />
            <path d="M162 190 C202 175, 306 175, 346 190" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.85" />
          </g>
        </g>
      </g>
    </g>

    <!-- ===================== 4. LEFT MOUSE & FULL 65% MECHANICAL KEYBOARD ===================== -->
    <g class="peripherals-layer" filter="url(#softShadow)">
      <g id="mini-mouse" class="mini-mouse" transform="translate(42, 248)">
        <rect x="0" y="0" width="40" height="50" rx="19" fill="#eceef4" stroke="#2c2c34" stroke-width="3.2" />
        <path id="mouse-btn-left" class="mouse-btn" d="M2 19 C2 8, 9 2, 19 2 L19 21 L2 21 Z" fill="transparent" />
        <path id="mouse-btn-right" class="mouse-btn" d="M21 2 C31 2, 38 8, 38 19 L38 21 L21 21 Z" fill="transparent" />
        <line x1="20" y1="2" x2="20" y2="21" stroke="#2c2c34" stroke-width="2.4" />
        <line x1="2" y1="21" x2="38" y2="21" stroke="#2c2c34" stroke-width="2.2" />
        <rect class="mouse-wheel" x="17" y="7" width="6" height="10" rx="3" fill="#c92438" />
      </g>

      <g id="mini-keyboard" class="mini-keyboard">
        <rect
          x="102"
          y="228"
          width="312"
          height="90"
          rx="10"
          fill="#22222c"
          stroke="#131319"
          stroke-width="3.5"
        />
        <line x1="114" y1="315" x2="402" y2="315" stroke="#c92438" stroke-width="2.5" opacity="0.75" stroke-linecap="round" />
        <g id="keyboard-keys-layer"></g>
      </g>

      <!-- Bored Ruby Gem (smoothly pops up on desk edge in bored mood) -->
      <g class="layer-ruby">
        <g transform="translate(254, 226)">
          <polygon points="0,-13 14,-3 9,12 -9,12 -14,-3" fill="url(#rubyGrad)" stroke="#3d3d42" stroke-width="3" stroke-linejoin="round" />
          <polygon points="0,-13 6,-2 -6,-2" fill="#ff9eb0" opacity="0.7" />
        </g>
      </g>
    </g>

    <!-- ===================== 5. UNIFIED LIVE WINGS LAYER (DRIVES EVERY MOOD & INTERACTION!) ===================== -->
    <g id="wings-layer" class="wings-layer" filter="url(#wingShadow)">
      <!-- Wing-attached prop: Reject Sign (tracks left wing tip smoothly!) -->
      <g id="prop-reject-anchor" class="layer-reject">
        <line x1="0" y1="4" x2="-12" y2="-48" stroke="#7c5326" stroke-width="4.8" stroke-linecap="round" />
        <rect x="-42" y="-88" width="52" height="44" rx="7" fill="#ffffff" stroke="#3d3d42" stroke-width="3.6" transform="rotate(-12 -16 -66)" />
        <path d="M-26 -76 L-6 -56 M-6 -76 L-26 -56" stroke="#e02438" stroke-width="5.2" stroke-linecap="round" />
      </g>

      <!-- Wing-attached prop: Red Wine Glass (tracks right wing tip smoothly!) -->
      <g id="prop-wine-anchor" class="layer-wine">
        <path d="M-12 -34 C-12 -54, 16 -54, 16 -34 C16 -20, 6 -12, 2 -12 C-2 -12, -12 -20, -12 -34 Z" fill="#ffffff" fill-opacity="0.75" stroke="#3d3d42" stroke-width="3" />
        <path d="M-10 -33 C-10 -22, -2 -14, 2 -14 C6 -14, 14 -22, 14 -33 Z" fill="#c91830" />
        <line x1="2" y1="-12" x2="2" y2="6" stroke="#3d3d42" stroke-width="3" />
        <line x1="-8" y1="6" x2="12" y2="6" stroke="#3d3d42" stroke-width="3.4" stroke-linecap="round" />
      </g>

      <!-- Left Feathered Wing -->
      <g id="wing-group-left">
        <path
          id="wing-left-path"
          d=""
          fill="#636366"
          stroke="#3d3d42"
          stroke-width="4.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          id="wing-left-crease"
          d=""
          fill="none"
          stroke="#47474c"
          stroke-width="2.4"
          stroke-linecap="round"
          opacity="0.55"
        />
      </g>

      <!-- Right Feathered Wing -->
      <g id="wing-group-right">
        <path
          id="wing-right-path"
          d=""
          fill="#636366"
          stroke="#3d3d42"
          stroke-width="4.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          id="wing-right-crease"
          d=""
          fill="none"
          stroke="#47474c"
          stroke-width="2.4"
          stroke-linecap="round"
          opacity="0.55"
        />
      </g>
    </g>

    <!-- ===================== 6. OFFICIAL HEAD + WHITE RUFF COLLAR + INDEPENDENT EXPRESSION LAYER ===================== -->
    <g class="rig-transform-sync">
      <g class="mephisto-breathe">
        <g id="mephisto-hitbox" class="mephisto-squish">
          <!-- Official Head + White Pleated Ruff Collar (sits seamlessly ON TOP of wing roots!) -->
          <image
            id="mephisto-sprite"
            class="mephisto-sprite"
            x="96"
            y="2"
            width="316"
            height="316"
            preserveAspectRatio="xMidYMid meet"
          />

          <!-- INDEPENDENT EXPRESSION LAYER (表情独立图层 — 100% mutually exclusive, ZERO overlap!) -->
          <!-- Aligned to exact measured eye centers: Left (213.3, 111.5), Right (294.7, 111.5) -->
          <g class="expression-layer">
            <!-- Soft blush boost (grabbed / privacy / proud) -->
            <g class="expr-blush-boost">
              <ellipse cx="195" cy="133" rx="13" ry="8" fill="#f27d95" opacity="0.45" />
              <ellipse cx="313" cy="133" rx="13" ry="8" fill="#f27d95" opacity="0.45" />
            </g>

            <!-- 1. DEFAULT OFFICIAL HALF-LIDDED EYES (可以 / 生气 / 得意 / 优雅) -->
            <g class="expr-normal-eyes">
              <!-- Left eye -->
              <g transform="translate(213.3, 111.5)">
                <path
                  d="M-15.5 -6.5 L15.5 -6.5 C15.5 11, -15.5 11, -15.5 -6.5 Z"
                  fill="#ffffff"
                  stroke="#4a2e2c"
                  stroke-width="3.2"
                  stroke-linejoin="round"
                />
                <path
                  d="M-11 -6.2 L11 -6.2 C10.5 6.8, -10.5 6.8, -11 -6.2 Z"
                  fill="#61161d"
                />
                <line x1="-16.8" y1="-6.5" x2="16.8" y2="-6.5" stroke="#4a2e2c" stroke-width="3.4" stroke-linecap="round" />
              </g>
              <!-- Right eye -->
              <g transform="translate(294.7, 111.5)">
                <path
                  d="M-15.5 -6.5 L15.5 -6.5 C15.5 11, -15.5 11, -15.5 -6.5 Z"
                  fill="#ffffff"
                  stroke="#4a2e2c"
                  stroke-width="3.2"
                  stroke-linejoin="round"
                />
                <path
                  d="M-11 -6.2 L11 -6.2 C10.5 6.8, -10.5 6.8, -11 -6.2 Z"
                  fill="#61161d"
                />
                <line x1="-16.8" y1="-6.5" x2="16.8" y2="-6.5" stroke="#4a2e2c" stroke-width="3.4" stroke-linecap="round" />
              </g>
            </g>

            <!-- 2. BORED EXTRA-SLEEPY EYES (无聊 — matches official 无聊 sticker!) -->
            <g class="expr-bored-eyes">
              <g transform="translate(213.3, 112.5)">
                <path
                  d="M-15 -2 L15 -2 C14 7, -14 7, -15 -2 Z"
                  fill="#ffffff"
                  stroke="#4a2e2c"
                  stroke-width="3"
                  stroke-linejoin="round"
                />
                <path d="M-10.5 -1.8 L10.5 -1.8 C9.5 4.2, -9.5 4.2, -10.5 -1.8 Z" fill="#61161d" />
                <line x1="-16.5" y1="-2.2" x2="16.5" y2="-2.2" stroke="#4a2e2c" stroke-width="3.6" stroke-linecap="round" />
              </g>
              <g transform="translate(294.7, 112.5)">
                <path
                  d="M-15 -2 L15 -2 C14 7, -14 7, -15 -2 Z"
                  fill="#ffffff"
                  stroke="#4a2e2c"
                  stroke-width="3"
                  stroke-linejoin="round"
                />
                <path d="M-10.5 -1.8 L10.5 -1.8 C9.5 4.2, -9.5 4.2, -10.5 -1.8 Z" fill="#61161d" />
                <line x1="-16.5" y1="-2.2" x2="16.5" y2="-2.2" stroke="#4a2e2c" stroke-width="3.6" stroke-linecap="round" />
              </g>
            </g>

            <!-- 3. CUTE FLAT ROUND SURPRISED EYES (! / 抱起 — 100% matching IMG_E2584 Row 2 Col 4 '!' sticker!) -->
            <g class="expr-wide-eyes">
              <g transform="translate(213.3, 111.5)">
                <circle cx="0" cy="0" r="14.2" fill="#ffffff" stroke="#4a2e2c" stroke-width="3.2" />
                <circle cx="0" cy="0" r="10.2" fill="#5b181f" />
              </g>
              <g transform="translate(294.7, 111.5)">
                <circle cx="0" cy="0" r="14.2" fill="#ffffff" stroke="#4a2e2c" stroke-width="3.2" />
                <circle cx="0" cy="0" r="10.2" fill="#5b181f" />
              </g>
            </g>

            <!-- 4. CLEAN CLOSED EYES (没眼看 / 晚安 / 沉思 / 拒绝 / 眨眼 — matching official stickers!) -->
            <g class="expr-closed-eyes">
              <path d="M198 113 Q213.3 116 228.5 113" fill="none" stroke="#423332" stroke-width="3.6" stroke-linecap="round" />
              <path d="M279.5 113 Q294.7 116 310 113" fill="none" stroke="#423332" stroke-width="3.6" stroke-linecap="round" />
            </g>

            <!-- 5. CUTE FLAT DIZZY SPIRAL EYES (晕 蚊香眼) -->
            <g class="expr-dizzy-eyes">
              <g transform="translate(213.3, 111.5)">
                <circle cx="0" cy="0" r="14.2" fill="#fff9f9" stroke="#4a2e2c" stroke-width="3.2" />
                <path
                  class="dizzy-spiral"
                  d="M0 0 m-0.8 0 a1.8 1.8 0 1 0 3.6 0 a4.4 4.4 0 1 0 -8.8 0 a7.4 7.4 0 1 0 14.8 0 a9.8 9.8 0 1 0 -18 0"
                  fill="none"
                  stroke="#6b1a22"
                  stroke-width="2.6"
                  stroke-linecap="round"
                />
              </g>
              <g transform="translate(294.7, 111.5)">
                <circle cx="0" cy="0" r="14.2" fill="#fff9f9" stroke="#4a2e2c" stroke-width="3.2" />
                <path
                  class="dizzy-spiral"
                  d="M0 0 m-0.8 0 a1.8 1.8 0 1 0 3.6 0 a4.4 4.4 0 1 0 -8.8 0 a7.4 7.4 0 1 0 14.8 0 a9.8 9.8 0 1 0 -18 0"
                  fill="none"
                  stroke="#6b1a22"
                  stroke-width="2.6"
                  stroke-linecap="round"
                />
              </g>
            </g>

            <!-- Furrowed angry eyebrows (matches official 生气 sticker!) -->
            <g class="expr-angry-brows">
              <path d="M204 92 L226 101" stroke="#423332" stroke-width="4" stroke-linecap="round" />
              <path d="M304 92 L282 101" stroke="#423332" stroke-width="4" stroke-linecap="round" />
            </g>

            <!-- Cute open beak overlay when speaking ("嘎！") -->
            <g class="expr-beak-open">
              <path d="M242 121 Q254 140 266 121 Z" fill="#a82838" stroke="#3c3736" stroke-width="3.2" stroke-linejoin="round" />
            </g>
          </g>

          <!-- Privacy spark accent (没眼看) -->
          <g class="layer-privacy-spark">
            <path d="M332 78 L343 66 L350 80 L361 73" fill="none" stroke="#ffbe2e" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
          </g>

          <!-- Crown (得意 — smooth spring drop-in) -->
          <g class="layer-crown">
            <path
              d="M224 52 L219 24 L239 39 L254 16 L269 39 L289 24 L284 52 Z"
              fill="#ffd34e"
              stroke="#3d3d42"
              stroke-width="3.8"
              stroke-linejoin="round"
            />
            <circle cx="254" cy="41" r="4" fill="#d92638" />
          </g>

          <!-- Mini Top Hat (优雅 — smooth spring drop-in) -->
          <g class="layer-hat">
            <ellipse cx="212" cy="56" rx="25" ry="7" fill="#2e2e36" stroke="#18181d" stroke-width="3.2" transform="rotate(-16 212 56)" />
            <path d="M196 52 L202 24 L229 33 L224 57 Z" fill="#373742" stroke="#18181d" stroke-width="3.2" stroke-linejoin="round" />
            <path d="M198 46 L225 53" stroke="#c92438" stroke-width="4.2" />
          </g>

          <!-- Alert Exclamation Mark (!) -->
          <g class="layer-alert">
            <path d="M356 48 L369 48 L366 92 L359 92 Z" fill="#e62b3c" stroke="#3d3d42" stroke-width="3.2" stroke-linejoin="round" />
            <circle cx="362" cy="107" r="6.5" fill="#e62b3c" stroke="#3d3d42" stroke-width="3.2" />
            <path d="M330 52 L339 38 L348 50" fill="none" stroke="#ffbe2e" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
          </g>

          <!-- Thinking Swirl Bubble (沉思) -->
          <g class="layer-thinking">
            <circle cx="164" cy="86" r="5.5" fill="#ffffff" stroke="#3d3d42" stroke-width="2.6" />
            <circle cx="148" cy="70" r="7.5" fill="#ffffff" stroke="#3d3d42" stroke-width="2.6" />
            <circle cx="120" cy="46" r="24" fill="#ffffff" stroke="#3d3d42" stroke-width="3.2" />
            <path
              d="M120 46 m-2 0 a2.2 2.2 0 1 0 4.4 0 a5.5 5.5 0 1 0 -11 0 a9 9 0 1 0 18 0 a12 12 0 1 0 -24 0"
              fill="none"
              stroke="#484852"
              stroke-width="2.5"
              stroke-linecap="round"
            />
          </g>

          <!-- Sparkles (得意 / 优雅) -->
          <g class="layer-sparkles" fill="#ffd24d" stroke="#3d3d42" stroke-width="1.6">
            <path class="sparkle-1" d="M142 92 L146 79 L150 92 L163 96 L150 100 L146 113 L142 100 L129 96 Z" />
            <path class="sparkle-2" d="M360 82 L363 72 L366 82 L376 85 L366 88 L363 98 L360 88 L350 85 Z" />
          </g>

          <!-- Sleep Zzz -->
          <g class="layer-zzz" fill="#7cb8f0" stroke="#3d3d42" stroke-width="2" font-family="system-ui, sans-serif" font-weight="900">
            <text class="zzz-1" x="336" y="78" font-size="20">Z</text>
            <text class="zzz-2" x="356" y="58" font-size="24">Z</text>
            <text class="zzz-3" x="378" y="36" font-size="28">Z</text>
          </g>

          <!-- Dizzy orbiting halo & stars -->
          <g class="layer-dizzy-halo">
            <ellipse cx="254" cy="34" rx="70" ry="15" fill="none" stroke="#ffd24d" stroke-width="3.2" stroke-dasharray="11 7" opacity="0.9" />
            <g class="dizzy-stars" fill="#ffd24d" stroke="#3d3d42" stroke-width="2" stroke-linejoin="round">
              <path class="d-star-1" d="M188 28 L192 17 L196 28 L207 31 L196 34 L192 45 L188 34 L177 31 Z" />
              <path class="d-star-2" d="M312 24 L315 14 L318 24 L328 27 L318 30 L315 40 L312 30 L302 27 Z" />
              <path class="d-star-3" d="M252 10 L255 1 L258 10 L267 13 L258 16 L255 25 L252 16 L243 13 Z" />
            </g>
          </g>
        </g>
      </g>
    </g>

    <!-- ===================== 7. TWO HUGGING HANDS (SYNCED TO SAME UNIFIED RIG WHEN LIFTED!) ===================== -->
    <g class="rig-transform-sync grab-hands">
      <g class="grab-hand-left">
        <path d="M90 190 L166 186 L168 226 L94 234 Z" fill="#ffe0c8" stroke="#3d3d42" stroke-width="4" stroke-linejoin="round" />
        <path
          d="M162 180
             C175 170, 194 174, 196 185
             C206 186, 210 197, 202 203
             C209 208, 206 220, 196 222
             C198 230, 188 238, 173 232
             L160 226 Z"
          fill="#ffe4cf"
          stroke="#3d3d42"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path d="M183 188 L196 188 M184 202 L200 202 M182 215 L196 216" stroke="#3d3d42" stroke-width="2.6" stroke-linecap="round" />
      </g>

      <g class="grab-hand-right">
        <path d="M418 190 L342 186 L340 226 L414 234 Z" fill="#ffe0c8" stroke="#3d3d42" stroke-width="4" stroke-linejoin="round" />
        <path
          d="M346 180
             C333 170, 314 174, 312 185
             C302 186, 298 197, 306 203
             C299 208, 302 220, 312 222
             C310 230, 320 238, 335 232
             L348 226 Z"
          fill="#ffe4cf"
          stroke="#3d3d42"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path d="M325 188 L312 188 M324 202 L308 202 M326 215 L312 216" stroke="#3d3d42" stroke-width="2.6" stroke-linecap="round" />
      </g>
    </g>

    <!-- Dynamic particle layer (feathers / sparks) -->
    <g id="particle-layer"></g>
  </svg>
  `;
}
