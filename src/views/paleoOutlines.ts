/**
 * High-Fidelity Recognizable Paleogeographic Continent Outlines (0–4,200 Ma)
 *
 * Provides recognizable continental coastlines and supercontinent configurations
 * for Equirectangular projection (viewBox: 0 0 720 360).
 *
 * Coordinate mapping:
 *   x = ((lng + 180) / 360) * 720  [-180° to +180° -> 0 to 720]
 *   y = ((90 - lat) / 180) * 360   [+90° to -90°   -> 0 to 360]
 */

export interface PaleogeographyEraData {
  configurationName: string;
  eraSummary: string;
  epochLabel: string;
  svgContent: string;
}

export function getPaleogeographyEraData(ageMa: number): PaleogeographyEraData {
  if (ageMa > 541) {
    return {
      configurationName: 'Precambrian Cratons, Rodinia / Pannotia & Mirovia Ocean (4,200–541 Ma)',
      eraSummary: 'Equatorial Rodinia / Pannotia Supercontinent surrounded by global Mirovia Superocean',
      epochLabel: 'Precambrian Cratons',
      svgContent: getPrecambrianSvg(),
    };
  }

  if (ageMa > 251.9) {
    return {
      configurationName: 'Late Paleozoic Supercontinent Pangaea & Panthalassa Superocean (252–541 Ma)',
      eraSummary: 'C-shaped Pangaea uniting all continents, indented by the tropical Tethys Ocean',
      epochLabel: 'Pangaea Supercontinent',
      svgContent: getPangaeaSvg(),
    };
  }

  if (ageMa > 145) {
    return {
      configurationName: 'Mesozoic Laurasia & Gondwana Supercontinents (145–252 Ma)',
      eraSummary: 'Laurasia in the north and Gondwana in the south, split by the expanding Tethys Sea',
      epochLabel: 'Laurasia & Gondwana',
      svgContent: getMesozoicSplitSvg(),
    };
  }

  if (ageMa > 66) {
    return {
      configurationName: 'Late Cretaceous Island Continents & Seaways (66–145 Ma)',
      eraSummary: 'Laramidia & Appalachia divided by Western Interior Seaway; South Atlantic unzipping',
      epochLabel: 'Cretaceous Seaways',
      svgContent: getCretaceousSvg(),
    };
  }

  return {
    configurationName: 'Modern Cenozoic Continents (0–66 Ma)',
    eraSummary: 'Recognizable modern continental coastlines, drifting continents & polar caps',
    epochLabel: 'Modern Continents',
    svgContent: getModernCenozoicSvg(),
  };
}

/**
 * Modern Cenozoic (0–66 Ma): High-fidelity, recognizable continental outlines
 */
function getModernCenozoicSvg(): string {
  return `
    <!-- Ocean Backdrop Labels -->
    <text x="130" y="210" fill="#1e3a5f" font-size="11" font-style="italic" font-weight="600">Pacific Ocean</text>
    <text x="640" y="160" fill="#1e3a5f" font-size="10" font-style="italic" font-weight="600">Pacific</text>
    <text x="290" y="150" fill="#1e3a5f" font-size="11" font-style="italic" font-weight="600">Atlantic Ocean</text>
    <text x="490" y="240" fill="#1e3a5f" font-size="11" font-style="italic" font-weight="600">Indian Ocean</text>
    <text x="360" y="24" fill="#1e3a5f" font-size="10" font-style="italic" font-weight="600" text-anchor="middle">Arctic Ocean</text>

    <!-- North America (Alaska, Hudson Bay, California/Baja, Florida, Central America) -->
    <g class="continent-north-america">
      <path
        d="M 32,54
           Q 46,38 60,38
           L 100,42 L 140,40 L 170,32 L 200,40
           L 214,48 L 226,62
           L 204,64 L 186,84 L 176,74 L 194,58
           L 232,68 L 246,78 L 236,90
           L 224,94 L 216,104 L 208,114
           L 202,134 L 196,134 L 194,122
           L 178,120 L 166,130
           L 178,136 L 174,142
           L 164,152 L 178,162 L 194,166 L 198,162
           L 170,154 L 150,140
           L 134,136 L 130,122 L 138,122 L 138,114
           L 118,106 L 114,94
           L 108,82 L 100,72
           L 82,66 L 56,66
           L 36,60 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <!-- Greenland -->
      <path
        d="M 264,28 Q 288,24 300,38 L 294,62 L 272,66 L 258,48 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.1"
      />
      <text x="150" y="90" fill="#cbd5e1" font-size="10.5" font-weight="600">North America</text>
      <text x="270" y="48" fill="#94a3b8" font-size="8.5">Greenland</text>
    </g>

    <!-- South America (Caribbean, Amazon/Brazil bulge, Andes, Rio de la Plata, Patagonia, Cape Horn) -->
    <g class="continent-south-america">
      <path
        d="M 198,162
           L 216,158 L 238,162 L 256,170
           L 278,180 L 292,192 L 286,210
           L 272,228 L 260,244
           L 248,252 L 240,256
           L 234,272 L 228,284
           L 224,292 L 218,290 L 222,282
           L 218,266 L 214,240 L 212,216
           L 204,204 L 196,190
           L 200,176 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="240" y="215" fill="#cbd5e1" font-size="10.5" font-weight="600">South America</text>
    </g>

    <!-- Africa (Gibraltar, Mediterranean, Red Sea, Horn, Cape of Good Hope, Gulf of Guinea, West Africa Bulge) -->
    <g class="continent-africa">
      <path
        d="M 348,108
           L 374,106 L 396,114 L 418,116
           L 426,122 L 438,142 L 448,154
           L 464,158 L 458,168 L 444,180
           L 438,198 L 434,222 L 424,240
           L 412,250 L 398,250 L 388,242
           L 380,224 L 376,196
           L 374,180 L 366,172 L 350,172
           L 338,172 L 324,156 L 326,140
           L 334,124 L 344,112 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <!-- Madagascar -->
      <path
        d="M 450,204 L 458,212 L 454,232 L 446,226 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1"
      />
      <text x="385" y="185" fill="#cbd5e1" font-size="11" font-weight="600">Africa</text>
    </g>

    <!-- Eurasia (Iberia, British Isles, Scandinavia, Italy, Arabia, India, Siberia, China, Japan, SE Asia) -->
    <g class="continent-eurasia">
      <!-- Main Eurasia Landmass -->
      <path
        d="M 360,108
           L 366,94 L 380,88 L 394,76 L 410,54
           L 430,48 L 470,42 L 520,36 L 570,30 L 620,38 L 670,44 L 712,48
           L 716,56 L 702,68 L 696,82 L 686,76 L 670,72 L 650,82
           L 634,92 L 620,104 L 604,116 L 590,132
           L 576,140 L 580,158 L 568,172 L 562,152
           L 540,128 L 480,90 L 430,76 L 380,80
           L 370,96 L 360,108 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <!-- Iberian Peninsula -->
      <path d="M 346,110 L 358,108 L 362,118 L 346,122 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <!-- British Isles -->
      <path d="M 350,70 L 358,68 L 356,82 L 348,82 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <path d="M 342,72 L 346,72 L 344,80 L 340,78 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <!-- Scandinavia -->
      <path d="M 380,44 L 406,38 L 412,56 L 394,76 L 382,68 Z" fill="#1e293b" stroke="#64748b" stroke-width="1.1" />
      <!-- Italy Boot -->
      <path d="M 382,92 L 392,94 L 388,104 L 382,98 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <!-- Arabian Peninsula -->
      <path d="M 432,122 L 456,120 L 472,138 L 458,154 L 440,146 Z" fill="#1e293b" stroke="#64748b" stroke-width="1.1" />
      <!-- Indian Subcontinent (Triangular Wedge) -->
      <path d="M 496,128 L 536,126 L 538,140 L 518,166 L 500,142 Z" fill="#1e293b" stroke="#64748b" stroke-width="1.1" />
      <!-- Japan Arc -->
      <path d="M 628,94 L 642,92 L 646,104 L 634,112 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <!-- Indonesian Arc / New Guinea -->
      <path d="M 552,176 L 566,188 L 562,192 L 548,180 Z" fill="#1e293b" stroke="#64748b" stroke-width="0.9" />
      <path d="M 576,172 L 594,170 L 594,186 L 578,186 Z" fill="#1e293b" stroke="#64748b" stroke-width="0.9" />
      <path d="M 626,184 L 662,188 L 658,198 L 624,192 Z" fill="#1e293b" stroke="#64748b" stroke-width="0.9" />

      <text x="490" y="80" fill="#cbd5e1" font-size="12" font-weight="600">Eurasia</text>
      <text x="510" y="146" fill="#cbd5e1" font-size="9" font-weight="600">India</text>
      <text x="444" y="138" fill="#94a3b8" font-size="8">Arabia</text>
    </g>

    <!-- Australia & Tasmania -->
    <g class="continent-australia">
      <path
        d="M 632,204 L 646,202 L 650,214 L 638,216 L 632,210
           L 612,212 L 592,218 L 588,230
           L 590,244 L 602,254
           L 618,248 L 634,248
           L 646,258 L 658,256
           L 664,242 L 664,222 L 652,214 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <!-- Tasmania -->
      <path d="M 650,264 L 656,264 L 654,272 L 648,270 Z" fill="#1e293b" stroke="#64748b" stroke-width="1" />
      <text x="620" y="235" fill="#cbd5e1" font-size="10.5" font-weight="600">Australia</text>
    </g>

    <!-- Antarctica Polar Cap & Peninsula -->
    <g class="continent-antarctica">
      <path
        d="M 224,306 L 232,308 L 230,320 L 222,322 Z"
        fill="#1e293b"
        stroke="#64748b"
        stroke-width="1.1"
      />
      <path
        d="M 100,336
           Q 240,326 360,332
           Q 480,328 620,336
           L 680,358 L 40,358 Z"
        fill="#1a2538"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="360" y="348" fill="#cbd5e1" font-size="10" font-weight="600" text-anchor="middle">Antarctica</text>
    </g>
  `;
}

/**
 * Late Cretaceous (66–145 Ma):
 * Laramidia & Appalachia separated by Western Interior Seaway, young South Atlantic opening
 */
function getCretaceousSvg(): string {
  return `
    <!-- Cretaceous Seaways Background -->
    <text x="360" y="24" fill="#1e3a5f" font-size="10" font-style="italic" font-weight="600" text-anchor="middle">Boreal Sea</text>
    <text x="490" y="160" fill="#1e3a5f" font-size="12" font-style="italic" font-weight="600">Tethys Ocean</text>
    <text x="630" y="180" fill="#1e3a5f" font-size="11" font-style="italic" font-weight="600">Panthalassa</text>

    <!-- Western Interior Seaway Ribbon -->
    <path
      d="M 120,44 L 175,44 L 195,142 L 145,152 Z"
      fill="rgba(14, 165, 233, 0.22)"
      stroke="#0284c7"
      stroke-width="1.5"
      stroke-dasharray="5 3"
    />
    <text x="162" y="76" fill="#38bdf8" font-size="9" font-weight="700" text-anchor="middle" transform="rotate(76, 162, 76)">
      Western Interior Seaway
    </text>

    <!-- Laramidia (Western North America from Alaska to Mexico) -->
    <g class="landmass-laramidia">
      <path
        d="M 34,52
           Q 48,40 70,42
           L 115,48 L 122,86 L 126,118 L 140,152
           L 126,156 L 108,136 L 102,112 L 86,84
           L 54,68 L 34,60 Z"
        fill="#1e3a5f"
        stroke="#38bdf8"
        stroke-width="1.4"
      />
      <text x="82" y="102" fill="#ffffff" font-size="10.5" font-weight="700">Laramidia</text>
      <text x="82" y="114" fill="#93c5fd" font-size="8">(T-rex &amp; Triceratops)</text>
    </g>

    <!-- Appalachia (Eastern North America) -->
    <g class="landmass-appalachia">
      <path
        d="M 180,48
           L 225,52 L 235,78 L 228,102 L 215,124 L 194,136
           L 182,122 L 176,92 L 176,64 Z"
        fill="#1e3a5f"
        stroke="#38bdf8"
        stroke-width="1.4"
      />
      <text x="204" y="92" fill="#ffffff" font-size="10.5" font-weight="700">Appalachia</text>
    </g>

    <!-- South America & Africa (Young South Atlantic Rifting Apart) -->
    <g class="landmass-south-america-cretaceous">
      <path
        d="M 194,166
           L 220,164 L 238,174 L 246,192 L 238,222
           L 228,252 L 218,284 L 210,278 L 204,242
           L 194,208 L 192,180 Z"
        fill="#1b2a47"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="210" y="222" fill="#cbd5e1" font-size="9.5" font-weight="600">South America</text>
    </g>

    <!-- Young South Atlantic Seaway -->
    <text x="268" y="228" fill="#38bdf8" font-size="8.5" font-style="italic">Young South Atlantic</text>

    <g class="landmass-africa-cretaceous">
      <path
        d="M 304,122
           L 348,118 L 388,124 L 412,136 L 424,158
           L 412,188 L 398,226 L 378,252 L 364,244
           L 354,212 L 344,188 L 322,176 L 298,154
           L 296,136 Z"
        fill="#1b2a47"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="355" y="185" fill="#cbd5e1" font-size="10.5" font-weight="600">Africa</text>
    </g>

    <!-- Drifting Indian Island Continent in Tethys Ocean -->
    <g class="landmass-india-cretaceous">
      <path
        d="M 458,212 L 484,204 L 488,224 L 466,236 Z"
        fill="#2e2042"
        stroke="#a78bfa"
        stroke-width="1.3"
      />
      <text x="472" y="218" fill="#e9d5ff" font-size="8.5" font-weight="700">India (Drifting)</text>
    </g>

    <!-- Eurasia Cretaceous Mainland & Island Arc -->
    <g class="landmass-eurasia-cretaceous">
      <path
        d="M 340,94
           L 380,82 L 430,76 L 490,68 L 560,62 L 630,74 L 684,82
           L 672,110 L 638,126 L 594,142 L 542,138 L 478,114
           L 412,108 L 362,104 Z"
        fill="#1b2a47"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="510" y="104" fill="#cbd5e1" font-size="11.5" font-weight="600">Eurasia (Asian Mainland)</text>
      <!-- European Chalk Sea Archipelago -->
      <circle cx="316" cy="98" r="7" fill="#1b2a47" stroke="#64748b" stroke-width="1" />
      <circle cx="334" cy="106" r="9" fill="#1b2a47" stroke="#64748b" stroke-width="1" />
      <text x="325" y="86" fill="#38bdf8" font-size="8" text-anchor="middle">European Archipelago</text>
    </g>

    <!-- Australia & Antarctica (Still Linked) -->
    <g class="landmass-east-gondwana">
      <path
        d="M 420,298
           Q 500,284 570,274
           L 628,266 L 642,284 L 620,314 L 540,332
           L 440,338 Z"
        fill="#1b2a47"
        stroke="#64748b"
        stroke-width="1.2"
      />
      <text x="530" y="306" fill="#cbd5e1" font-size="10" font-weight="600">Australia-Antarctica (East Gondwana)</text>
    </g>
  `;
}

/**
 * Mesozoic (145–252 Ma): Laurasia in North & Gondwana in South
 */
function getMesozoicSplitSvg(): string {
  return `
    <text x="140" y="170" fill="#1e3a5f" font-size="13" font-style="italic" font-weight="600">Panthalassa Superocean</text>
    <text x="580" y="160" fill="#34d399" font-size="12" font-style="italic" font-weight="600">Expanding Tethys Sea</text>

    <!-- Laurasia Supercontinent -->
    <g class="landmass-laurasia">
      <path
        d="M 150,74
           L 240,64 L 330,58 L 440,62 L 530,72 L 600,90
           L 580,142 L 510,154 L 430,146 L 360,132 L 280,142
           L 200,156 L 160,126 Z"
        fill="#172b4d"
        stroke="#38bdf8"
        stroke-width="1.5"
      />
      <text x="360" y="105" fill="#ffffff" font-size="14" font-weight="700" text-anchor="middle">
        LAURASIA SUPERCONTINENT
      </text>
      <text x="360" y="122" fill="#93c5fd" font-size="9" text-anchor="middle">
        (Ancestral North America + Greenland + Eurasia)
      </text>
    </g>

    <!-- Tethys Sea Ribbon -->
    <path
      d="M 330,148 Q 440,158 560,166"
      stroke="#34d399"
      stroke-width="3"
      stroke-dasharray="6 4"
      fill="none"
    />
    <text x="440" y="180" fill="#34d399" font-size="10" font-weight="600" text-anchor="middle">
      ◄ Tethys Seaway Dividing Supercontinents ►
    </text>

    <!-- Gondwana Supercontinent -->
    <g class="landmass-gondwana">
      <path
        d="M 240,192
           L 320,182 L 410,184 L 490,196 L 560,222
           L 540,284 L 470,314 L 380,322 L 290,308
           L 240,268 L 226,226 Z"
        fill="#1b2a47"
        stroke="#38bdf8"
        stroke-width="1.5"
      />
      <text x="390" y="250" fill="#ffffff" font-size="14" font-weight="700" text-anchor="middle">
        GONDWANA SUPERCONTINENT
      </text>
      <text x="390" y="267" fill="#93c5fd" font-size="9" text-anchor="middle">
        (South America + Africa + India + Antarctica + Australia)
      </text>
    </g>
  `;
}

/**
 * Late Paleozoic Pangaea (252–541 Ma):
 * The iconic unified supercontinent surrounded by global Panthalassa Superocean
 */
function getPangaeaSvg(): string {
  return `
    <text x="120" y="180" fill="#1e3a5f" font-size="14" font-style="italic" font-weight="700">
      PANTHALASSA SUPEROCEAN
    </text>
    <text x="120" y="200" fill="#38bdf8" font-size="10" font-style="italic">
      (Global Primordial Ocean)
    </text>
    <text x="570" y="190" fill="#34d399" font-size="13" font-style="italic" font-weight="600">
      Tethys Bay
    </text>

    <!-- Pangaea Giant C-Shaped Crescent -->
    <g class="landmass-pangaea">
      <path
        d="M 270,72
           L 370,62 L 460,74 L 490,118 L 440,154
           L 390,172 L 350,188 L 390,214 L 450,232
           L 470,278 L 420,312 L 330,318 L 260,290
           L 240,238 L 260,180 L 250,126 Z"
        fill="#152642"
        stroke="#38bdf8"
        stroke-width="1.8"
      />
      <!-- Cathaysian / Siberian Blocks on Northeast Flank -->
      <path
        d="M 500,82 L 560,94 L 540,132 L 488,122 Z"
        fill="#152642"
        stroke="#38bdf8"
        stroke-width="1.3"
      />
      <text x="350" y="140" fill="#ffffff" font-size="17" font-weight="800" text-anchor="middle">
        PANGAEA SUPERCONTINENT
      </text>
      <text x="350" y="160" fill="#93c5fd" font-size="10" font-weight="600" text-anchor="middle">
        All Earth's Landmasses United (Permian / Carboniferous)
      </text>
      <text x="330" y="250" fill="#cbd5e1" font-size="10" text-anchor="middle">
        Ancestral Core: Laurentia, Gondwana &amp; Baltica
      </text>
    </g>

    <!-- Deep Equatorial Tethys Gulf Embayment -->
    <path
      d="M 390,172 L 520,186 L 510,212 L 390,214 Z"
      fill="rgba(52, 211, 153, 0.12)"
      stroke="#34d399"
      stroke-width="1.2"
      stroke-dasharray="4 3"
    />
    <text x="450" y="202" fill="#34d399" font-size="9.5" font-weight="600" text-anchor="middle">
      Paleo-Tethys Embayment
    </text>
  `;
}

/**
 * Precambrian (541–4,200 Ma):
 * Rodinia / Pannotia Supercontinent & Mirovia Superocean
 */
function getPrecambrianSvg(): string {
  return `
    <text x="360" y="55" fill="#38bdf8" font-size="13" font-style="italic" font-weight="600" text-anchor="middle">
      Global Mirovia Superocean (Primordial Hydrosphere)
    </text>

    <!-- Rodinia / Pannotia Supercontinent Cratonic Collage -->
    <g class="landmass-rodinia">
      <!-- Laurentia Central Core -->
      <path
        d="M 290,130 L 410,124 L 430,204 L 305,212 Z"
        fill="#261b36"
        stroke="#a78bfa"
        stroke-width="1.6"
      />
      <text x="360" y="172" fill="#ffffff" font-size="12" font-weight="700" text-anchor="middle">
        Laurentia Craton
      </text>

      <!-- Flanking Amazonia & Baltica Cratons -->
      <path
        d="M 180,165 L 275,160 L 285,250 L 195,245 Z"
        fill="#1e293b"
        stroke="#818cf8"
        stroke-width="1.3"
      />
      <text x="235" y="210" fill="#cbd5e1" font-size="10" font-weight="600" text-anchor="middle">
        Amazonia / Baltica
      </text>

      <!-- East Gondwana / Australia / Antarctica Cratons -->
      <path
        d="M 445,145 L 545,140 L 530,240 L 440,230 Z"
        fill="#1e293b"
        stroke="#818cf8"
        stroke-width="1.3"
      />
      <text x="490" y="195" fill="#cbd5e1" font-size="10" font-weight="600" text-anchor="middle">
        East Gondwana Craton
      </text>

      <!-- Siberia Craton to the North -->
      <path
        d="M 330,80 L 420,76 L 415,116 L 335,118 Z"
        fill="#1e293b"
        stroke="#818cf8"
        stroke-width="1.2"
      />
      <text x="375" y="100" fill="#cbd5e1" font-size="9" font-weight="600" text-anchor="middle">
        Siberia Craton
      </text>

      <text x="360" y="280" fill="#e9d5ff" font-size="15" font-weight="800" text-anchor="middle">
        RODINIA / PANNOTIA SUPERCONTINENT
      </text>
      <text x="360" y="298" fill="#a78bfa" font-size="9.5" text-anchor="middle">
        Proterozoic Equatorial Supercontinent (4,200–541 Ma)
      </text>
    </g>
  `;
}
