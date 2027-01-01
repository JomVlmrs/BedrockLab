import '@fontsource/monocraft/latin-400.css';
import '@fontsource/monocraft/latin-600.css';
import '@fontsource/monocraft/latin-700.css';
import './bedrock-shared.css';
import * as THREE from 'three';

function startPanorama() {
  const container = document.getElementById('bedrock-panorama');
  if (!container) return;

  // Detect software WebGL strictly to tune rendering cost (never alter scene content)
  const isSoftwareGl = (() => {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  })();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false, // Voxel edges stay crisp and authentic like Bedrock Edition
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
  } catch {
    return;
  }

  const computeDpr = () => {
    if (isSoftwareGl) return 1;
    // Render crisp native pixel density (up to 2x) so voxel edges never look soft or blurry
    return Math.min(window.devicePixelRatio || 1, 2);
  };

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // Authentic vibrant Minecraft daylight colors
  renderer.setPixelRatio(computeDpr());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false;

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);

  // Bedrock Edition main-menu atmospheric daylight sky & seamless horizon haze
  const horizonHex = '#c5e0fb';
  const horizonColor = new THREE.Color(horizonHex);
  const scene = new THREE.Scene();
  scene.background = horizonColor;
  // Keep foreground and midground ridges razor-sharp; fog only dissolves the far world border
  scene.fog = new THREE.Fog(horizonColor, 38, 56);

  const computeFov = () => (window.innerWidth / window.innerHeight < 0.85 ? 74 : 80);
  const camera = new THREE.PerspectiveCamera(
    computeFov(),
    window.innerWidth / window.innerHeight,
    0.2,
    220
  );

  // --- Sun direction (warm morning-to-midday sun across the snow-peak vista) ---
  const sunDir = new THREE.Vector3(0.62, 0.38, -0.68).normalize();

  // --- Equirectangular Sky Dome with sunward atmospheric glow ---
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 128;
  const sctx = skyCanvas.getContext('2d');
  const skyGrad = sctx.createLinearGradient(0, 0, 0, 128);
  skyGrad.addColorStop(0.0, '#4684ee'); // Rich Bedrock zenith blue
  skyGrad.addColorStop(0.24, '#6aa2f7');
  skyGrad.addColorStop(0.42, '#9bc6fc');
  skyGrad.addColorStop(0.50, '#c8e3fc'); // Luminous horizon band
  skyGrad.addColorStop(0.58, '#d5e9fb');
  skyGrad.addColorStop(1.0, '#8fb8df');
  sctx.fillStyle = skyGrad;
  sctx.fillRect(0, 0, 16, 128);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(170, 20, 14),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  skyDome.matrixAutoUpdate = false;
  skyDome.updateMatrix();
  scene.add(skyDome);

  // Classic Bedrock square sun + soft warm halo sprite
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 64;
  haloCanvas.height = 64;
  const hctx = haloCanvas.getContext('2d');
  const haloGrad = hctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  haloGrad.addColorStop(0.0, 'rgba(255, 250, 214, 0.92)');
  haloGrad.addColorStop(0.22, 'rgba(255, 236, 178, 0.45)');
  haloGrad.addColorStop(0.55, 'rgba(255, 224, 158, 0.14)');
  haloGrad.addColorStop(1.0, 'rgba(255, 220, 150, 0.0)');
  hctx.fillStyle = haloGrad;
  hctx.fillRect(0, 0, 64, 64);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;

  const sunHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sunHalo.position.copy(sunDir).multiplyScalar(142);
  sunHalo.scale.set(66, 66, 1);
  scene.add(sunHalo);

  const sunMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: '#fffbe0', fog: false, depthWrite: false })
  );
  sunMesh.position.copy(sunDir).multiplyScalar(140);
  sunMesh.lookAt(0, 0, 0);
  sunMesh.matrixAutoUpdate = false;
  sunMesh.updateMatrix();
  scene.add(sunMesh);

  // Subtle horizon warm glow disc behind the sun
  const horizonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: '#ffe2ad',
      transparent: true,
      opacity: 0.42,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  horizonGlow.position.set(sunDir.x * 136, 6, sunDir.z * 136);
  horizonGlow.scale.set(125, 42, 1);
  scene.add(horizonGlow);

  // --- Classic Seeded 2D Perlin Gradient Noise ---
  function createPerlin(seed) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    const perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + t * (b - a);
    const grad = (h, x, y) => {
      switch (h & 7) {
        case 0: return x + y;
        case 1: return -x + y;
        case 2: return x - y;
        case 3: return -x - y;
        case 4: return x;
        case 5: return -x;
        case 6: return y;
        default: return -y;
      }
    };

    function noise2(x, y) {
      const xi = Math.floor(x) & 255;
      const yi = Math.floor(y) & 255;
      const xf = x - Math.floor(x);
      const yf = y - Math.floor(y);
      const u = fade(xf);
      const v = fade(yf);
      const aa = perm[perm[xi] + yi];
      const ab = perm[perm[xi] + yi + 1];
      const ba = perm[perm[xi + 1] + yi];
      const bb = perm[perm[xi + 1] + yi + 1];
      const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
      const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
      return lerp(x1, x2, v);
    }

    function fbm(x, y, octaves = 4) {
      let sum = 0;
      let amp = 0.5;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += noise2(x * freq, y * freq) * amp;
        norm += amp;
        freq *= 2.02;
        amp *= 0.5;
      }
      return sum / norm;
    }

    return { noise2, fbm };
  }

  const perlin = createPerlin(1210620); // Inspired by Bedrock 1.20/1.21 vista
  const ridgeNoise = createPerlin(883421);
  const detailNoise = createPerlin(491731);

  function hash2(x, z) {
    let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  // --- Faithful 16x16 Minecraft Bedrock Texture Atlas (8 cols x 4 rows = 128x64) ---
  const TILE = 16;
  const COLS = 8;
  const ROWS = 4;
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = TILE * COLS;
  atlasCanvas.height = TILE * ROWS;
  const actx = atlasCanvas.getContext('2d');
  actx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

  function drawTile(col, row, fn) {
    const ox = col * TILE;
    const oy = row * TILE;
    const px = (x, y, color) => {
      actx.fillStyle = color;
      actx.fillRect(ox + x, oy + y, 1, 1);
    };
    const fillNoise = (palette, seed) => {
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          px(x, y, palette[Math.floor(hash2(x + seed * 19, y + seed * 37) * palette.length)]);
        }
      }
    };
    fn(px, fillNoise, ox, oy);
  }

  const T = {
    GRASS_TOP: [0, 0],
    GRASS_SIDE: [1, 0],
    DIRT: [2, 0],
    STONE: [3, 0],
    GRANITE: [4, 0],
    GRAVEL: [5, 0],
    SAND: [6, 0],
    SNOW: [7, 0],
    SNOW_GRASS_SIDE: [0, 1],
    OAK_LOG_SIDE: [1, 1],
    OAK_LOG_TOP: [2, 1],
    BIRCH_LOG_SIDE: [3, 1],
    SPRUCE_LOG_SIDE: [4, 1],
    CHERRY_LOG_SIDE: [5, 1],
    OAK_LEAVES: [6, 1],
    BIRCH_LEAVES: [7, 1],
    SPRUCE_LEAVES: [0, 2],
    CHERRY_LEAVES: [1, 2],
    TALL_GRASS: [2, 2],
    POPPY: [3, 2],
    DANDELION: [4, 2],
    DAISY: [5, 2],
    SUGAR_CANE: [6, 2],
    MEADOW_GRASS_TOP: [7, 2],
    MOSS_STONE: [0, 3],
    CHERRY_GRASS_TOP: [1, 3],
    ANDESITE: [2, 3],
  };

  // Row 0: Terrain
  drawTile(...T.GRASS_TOP, (px, fill) =>
    fill(['#66b03e', '#5ca336', '#72bc47', '#559932', '#6ab542'], 1)
  );
  drawTile(...T.GRASS_SIDE, (px, fill) => {
    fill(['#866043', '#78553a', '#946b4c', '#6c4b33'], 2);
    const g = ['#66b03e', '#5ca336', '#73bd48', '#52942f'];
    for (let x = 0; x < 16; x++) {
      const h = 3 + Math.floor(hash2(x, 73) * 3);
      for (let y = 0; y < h; y++) {
        px(x, y, g[Math.floor(hash2(x + 11, y + 5) * g.length)]);
      }
      if (h < 15) px(x, h, '#523824'); // subtle Minecraft lip shadow
    }
  });
  drawTile(...T.DIRT, (px, fill) =>
    fill(['#866043', '#78553a', '#946b4c', '#6c4b33', '#7d593e'], 3)
  );
  drawTile(...T.STONE, (px, fill) => {
    fill(['#7e8082', '#747678', '#8b8d8f', '#6d6f71'], 4);
    for (let y = 0; y < 16; y += 2) {
      for (let x = 0; x < 14; x++) {
        if (hash2(x + y * 5, 44) > 0.78) {
          px(x, y, '#66686a');
          px(x + 1, y, '#66686a');
        }
      }
    }
  });
  drawTile(...T.GRANITE, (px, fill) =>
    fill(['#9e6c5b', '#8e6050', '#ab7967', '#7f5446', '#9a7161'], 5)
  );
  drawTile(...T.GRAVEL, (px, fill) =>
    fill(['#858280', '#73706e', '#999592', '#64615f', '#7f7c7a'], 6)
  );
  drawTile(...T.SAND, (px, fill) =>
    fill(['#dfd09c', '#d7c691', '#e8dca8', '#ccb985'], 7)
  );
  drawTile(...T.SNOW, (px, fill) =>
    fill(['#f4f9fc', '#ebf3f8', '#ffffff', '#e2edf5'], 8)
  );

  // Row 1: Snowy side, Logs, Leaves
  drawTile(...T.SNOW_GRASS_SIDE, (px, fill) => {
    fill(['#866043', '#78553a', '#946b4c', '#6c4b33'], 9);
    const s = ['#f4f9fc', '#e9f2f8', '#ffffff', '#dce8f2'];
    for (let x = 0; x < 16; x++) {
      const h = 3 + Math.floor(hash2(x + 3, 55) * 4);
      for (let y = 0; y < h; y++) {
        px(x, y, s[Math.floor(hash2(x, y + 19) * s.length)]);
      }
    }
  });
  drawTile(...T.OAK_LOG_SIDE, (px) => {
    const bark = ['#684e30', '#584127', '#765837', '#4d3921'];
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 16; y++) {
        px(x, y, hash2(x, y) > 0.72 ? '#44321c' : bark[(x + Math.floor(hash2(x, 4) * 2)) & 3]);
      }
    }
  });
  drawTile(...T.OAK_LOG_TOP, (px, fill) => {
    fill(['#ad8a58', '#9c7c4d', '#ba9763'], 10);
    for (let i = 0; i < 16; i++) {
      px(i, 0, '#5a4328'); px(i, 15, '#5a4328');
      px(0, i, '#5a4328'); px(15, i, '#5a4328');
    }
  });
  drawTile(...T.BIRCH_LOG_SIDE, (px, fill) => {
    fill(['#e8e6de', '#dcdad0', '#f1f0ea', '#d5d2c7'], 11);
    for (let i = 0; i < 9; i++) {
      const y = Math.floor(hash2(i, 12) * 15);
      const x0 = Math.floor(hash2(i, 24) * 12);
      const w = 2 + Math.floor(hash2(i, 36) * 4);
      for (let dx = 0; dx < w && x0 + dx < 16; dx++) {
        px(x0 + dx, y, dx % 3 === 0 ? '#2f2e2b' : '#4d4a44');
      }
    }
  });
  drawTile(...T.SPRUCE_LOG_SIDE, (px) => {
    const bark = ['#3d2917', '#4a321c', '#332212', '#523821'];
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 16; y++) {
        px(x, y, bark[(x + (hash2(x, y) > 0.6 ? 1 : 0)) & 3]);
      }
    }
  });
  drawTile(...T.CHERRY_LOG_SIDE, (px) => {
    const bark = ['#3a222b', '#492b36', '#2f1a22', '#573642'];
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 16; y++) {
        px(x, y, hash2(x, y * 3) > 0.85 ? '#6d4454' : bark[x & 3]);
      }
    }
  });

  const drawLeafTile = (col, row, palette, seed, holeChance = 0.16) => {
    drawTile(col, row, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = hash2(x + seed * 13, y + seed * 29);
          if (r < holeChance) continue; // crisp see-through pixel gaps (Fancy Graphics)
          const idx = Math.min(
            palette.length - 1,
            Math.floor(((r - holeChance) / (1 - holeChance)) * palette.length)
          );
          px(x, y, palette[idx]);
        }
      }
    });
  };
  drawLeafTile(...T.OAK_LEAVES, ['#357022', '#448a2b', '#2c5f1b', '#529c34', '#3b7d24'], 14, 0.16);
  drawLeafTile(...T.BIRCH_LEAVES, ['#538534', '#639940', '#48752c', '#74ad4a', '#5a8f38'], 15, 0.18);

  // Row 2: Spruce/Cherry leaves, Plants, Meadow grass
  drawLeafTile(...T.SPRUCE_LEAVES, ['#2a4d36', '#335d42', '#23402d', '#3d6e4f'], 16, 0.12);
  drawLeafTile(...T.CHERRY_LEAVES, ['#f4b7cf', '#eb9ec0', '#f9d0e1', '#e089b0', '#fce2ed'], 17, 0.15);

  drawTile(...T.TALL_GRASS, (px) => {
    const blades = [
      [3, 7], [5, 10], [7, 12], [9, 9], [11, 11], [13, 6], [4, 5], [10, 6],
    ];
    for (const [bx, bh] of blades) {
      for (let dy = 0; dy < bh; dy++) {
        const y = 15 - dy;
        const lean = dy > 5 && bx % 2 === 0 ? 1 : dy > 6 ? -1 : 0;
        const col = dy > bh - 3 ? '#7ac94d' : dy > 3 ? '#58a133' : '#3d7822';
        px(Math.max(0, Math.min(15, bx + lean)), y, col);
        if (dy < 4 && bx + 1 < 16) px(bx + 1, y, '#4a8a2b');
      }
    }
  });
  drawTile(...T.POPPY, (px) => {
    for (let y = 8; y < 16; y++) px(8, y, '#3f7f24');
    px(7, 12, '#4a8e2c'); px(9, 13, '#4a8e2c');
    for (let dy = 4; dy <= 7; dy++) {
      for (let dx = 6; dx <= 10; dx++) {
        if ((dx === 6 || dx === 10) && (dy === 4 || dy === 7)) continue;
        px(dx, dy, dx === 8 && dy === 6 ? '#2a1c17' : dy === 4 ? '#f24b3a' : '#d62727');
      }
    }
  });
  drawTile(...T.DANDELION, (px) => {
    for (let y = 9; y < 16; y++) px(8, y, '#468a28');
    px(7, 13, '#539c31');
    for (let dy = 5; dy <= 8; dy++) {
      for (let dx = 6; dx <= 10; dx++) {
        if ((dx === 6 || dx === 10) && (dy === 5 || dy === 8)) continue;
        px(dx, dy, dy <= 6 ? '#ffe44d' : '#e6bd20');
      }
    }
  });
  drawTile(...T.DAISY, (px) => {
    for (let y = 8; y < 16; y++) px(8, y, '#438727');
    const petals = [[6, 5], [7, 4], [9, 4], [10, 5], [6, 7], [7, 8], [9, 8], [10, 7], [8, 4], [8, 8], [6, 6], [10, 6]];
    for (const [x, y] of petals) px(x, y, '#f4f7f9');
    for (let dy = 5; dy <= 7; dy++) for (let dx = 7; dx <= 9; dx++) px(dx, dy, '#f5d238');
  });
  drawTile(...T.SUGAR_CANE, (px) => {
    const stalks = [3, 7, 11, 13];
    for (const sx of stalks) {
      for (let y = 0; y < 16; y++) {
        px(sx, y, y % 5 === 0 ? '#6ea645' : '#85bf53');
        if (sx + 1 < 16 && y % 3 !== 0) px(sx + 1, y, '#6da342');
      }
    }
  });
  drawTile(...T.MEADOW_GRASS_TOP, (px, fill) =>
    fill(['#5ca839', '#6ab844', '#509630', '#73c24a', '#62b03d'], 22)
  );

  // Row 3: Mossy stone, Cherry meadow grass, Andesite
  drawTile(...T.MOSS_STONE, (px, fill) => {
    fill(['#76797a', '#6a6d6e', '#828586', '#5f6263'], 23);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (hash2(x + 7, y + 41) > 0.6) px(x, y, hash2(x, y) > 0.5 ? '#4c7532' : '#5b8a3b');
      }
    }
  });
  drawTile(...T.CHERRY_GRASS_TOP, (px, fill) => {
    fill(['#72b859', '#68ab4f', '#7cc463', '#5ea146'], 24);
    for (let i = 0; i < 6; i++) {
      px(Math.floor(hash2(i, 91) * 16), Math.floor(hash2(i, 47) * 16), '#f5bfd5');
    }
  });
  drawTile(...T.ANDESITE, (px, fill) =>
    fill(['#8b8d8e', '#7e8182', '#97999a', '#747778'], 25)
  );

  const atlasTex = new THREE.CanvasTexture(atlasCanvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.magFilter = THREE.NearestFilter;
  atlasTex.minFilter = THREE.NearestFilter;
  atlasTex.generateMipmaps = false;

  // --- Separate scrolling crisp Minecraft Water texture ---
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = 16;
  waterCanvas.height = 16;
  const wctx = waterCanvas.getContext('2d');
  const waterPalette = ['#3876db', '#4384e6', '#2e6bcc', '#5293ee', '#3c7de0'];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ripple = Math.sin((x + y * 0.6) * 0.85) * 0.5 + 0.5;
      const idx = Math.min(waterPalette.length - 1, Math.floor((hash2(x, y) * 0.65 + ripple * 0.35) * waterPalette.length));
      wctx.fillStyle = waterPalette[idx];
      wctx.fillRect(x, y, 1, 1);
    }
  }
  const texWater = new THREE.CanvasTexture(waterCanvas);
  texWater.colorSpace = THREE.SRGBColorSpace;
  texWater.magFilter = THREE.NearestFilter;
  texWater.minFilter = THREE.NearestFilter;
  texWater.wrapS = THREE.RepeatWrapping;
  texWater.wrapT = THREE.RepeatWrapping;
  texWater.generateMipmaps = false;

  // --- Block IDs ---
  const B = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    GRANITE: 4,
    ANDESITE: 5,
    GRAVEL: 6,
    SAND: 7,
    SNOW: 8,
    SNOW_GRASS: 9,
    OAK_LOG: 10,
    BIRCH_LOG: 11,
    SPRUCE_LOG: 12,
    CHERRY_LOG: 13,
    OAK_LEAVES: 14,
    BIRCH_LEAVES: 15,
    SPRUCE_LEAVES: 16,
    CHERRY_LEAVES: 17,
    WATER: 18,
    MOSS_STONE: 19,
    CHERRY_GRASS: 20,
    MEADOW_GRASS: 21,
  };

  // True if block is fully opaque (blocks neighbor faces & casts vertex AO)
  const isOpaque = (id) =>
    id !== B.AIR &&
    id !== B.WATER &&
    id !== B.OAK_LEAVES &&
    id !== B.BIRCH_LEAVES &&
    id !== B.SPRUCE_LEAVES &&
    id !== B.CHERRY_LEAVES;

  const isLeaf = (id) =>
    id === B.OAK_LEAVES ||
    id === B.BIRCH_LEAVES ||
    id === B.SPRUCE_LEAVES ||
    id === B.CHERRY_LEAVES;

  // --- World Dimensions (vast 113x113 sweeping Bedrock valley) ---
  const RADIUS = 56;
  const SIZE = RADIUS * 2 + 1;
  const MIN_Y = -4;
  const MAX_Y = 38;
  const HEIGHT = MAX_Y - MIN_Y + 1;
  const SEA_LEVEL = 5;

  const grid = new Uint8Array(SIZE * SIZE * HEIGHT);
  const idx = (x, y, z) => ((y - MIN_Y) * SIZE + (x + RADIUS)) * SIZE + (z + RADIUS);

  const getBlock = (x, y, z) => {
    if (x < -RADIUS || x > RADIUS || z < -RADIUS || z > RADIUS || y < MIN_Y || y > MAX_Y) {
      return B.AIR;
    }
    return grid[idx(x, y, z)];
  };

  const setBlock = (x, y, z, id) => {
    if (x < -RADIUS || x > RADIUS || z < -RADIUS || z > RADIUS || y < MIN_Y || y > MAX_Y) return;
    grid[idx(x, y, z)] = id;
  };

  // Cross-plant decorations list ([x, y, z, tileCoord])
  const plants = [];
  const cherryCanopySpots = [];

  // Biome evaluation for authentic 360-degree Bedrock vista
  function getBiome(x, z) {
    // Angle around center:
    // -Z,+X (North-East): Dramatic snowy alpine peaks (Caves & Cliffs)
    // +X,+Z (South-East): Cherry Grove hillside ridge (Trails & Tales)
    // +Z (South): Sunlit flower meadow & oak/birch woods
    // -X (West): Windswept spruce/birch bay & mossy crags
    const n = detailNoise.fbm(x * 0.025, z * 0.025, 2);
    if (x > 10 && z > -2 && z < 34 && n > -0.15) return 'cherry';
    if (z < -12 && x > -22) return 'alpine';
    if (x < -14 && z < 16) return 'taiga';
    return 'meadow';
  }

  // Generate heightmap using domain-warped multi-octave Perlin noise
  const heightMap = new Int16Array(SIZE * SIZE);
  const hIdx = (x, z) => (x + RADIUS) * SIZE + (z + RADIUS);

  for (let x = -RADIUS; x <= RADIUS; x++) {
    for (let z = -RADIUS; z <= RADIUS; z++) {
      const dist = Math.hypot(x, z);
      const warpX = x + perlin.noise2(x * 0.03, z * 0.03) * 9;
      const warpZ = z + perlin.noise2(x * 0.03 + 31.7, z * 0.03 - 19.2) * 9;

      // Sweeping central lake & river channel curving cleanly beneath camera
      const riverCenterX = Math.sin(z * 0.055) * 14 - 4;
      const riverDist = Math.abs(x - riverCenterX);
      const lakeFactor = Math.max(0, 1 - Math.hypot(x + 2, z + 3) / 19);
      const riverCarve = Math.max(0, 1 - riverDist / 7.5) * 0.85;
      const waterCarve = Math.max(lakeFactor * 1.15, riverCarve);

      const base = perlin.fbm(warpX * 0.022, warpZ * 0.022, 4);
      const r1 = 1 - Math.abs(ridgeNoise.fbm(warpX * 0.032 + 5.3, warpZ * 0.032 - 8.1, 3));
      const ridged = Math.pow(Math.max(0, r1 - 0.18), 1.85);

      // Amphitheatre ring lifts distant horizons gently while opening the center vista
      const ring = Math.max(0, (dist - 15) / 36);
      const biome = getBiome(x, z);
      const mountainBoost =
        biome === 'alpine'
          ? 24 * Math.pow(ring, 0.95)
          : biome === 'cherry'
          ? 12 * Math.pow(ring, 0.85)
          : biome === 'taiga'
          ? 14 * Math.pow(ring, 0.92)
          : 8.5 * Math.pow(ring, 1.0);

      let raw = 6.2 + base * 9.5 + ridged * (5 + mountainBoost * 0.72) + ring * mountainBoost * 0.55;
      // Carve central serene lake + winding valley river
      raw -= waterCarve * (7.2 + Math.max(0, base) * 2.5);

      const h = Math.round(Math.max(MIN_Y + 1, Math.min(MAX_Y - 10, raw)));
      heightMap[hIdx(x, z)] = h;
    }
  }

  const getH = (x, z) => {
    if (x < -RADIUS || x > RADIUS || z < -RADIUS || z > RADIUS) return SEA_LEVEL;
    return heightMap[hIdx(x, z)];
  };

  // Fill terrain voxel columns
  for (let x = -RADIUS; x <= RADIUS; x++) {
    for (let z = -RADIUS; z <= RADIUS; z++) {
      const h = getH(x, z);
      const biome = getBiome(x, z);
      const slope = Math.max(
        Math.abs(getH(x - 1, z) - h),
        Math.abs(getH(x + 1, z) - h),
        Math.abs(getH(x, z - 1) - h),
        Math.abs(getH(x, z + 1) - h)
      );
      const rnd = hash2(x * 3 + 17, z * 5 - 23);

      // Compute lowest neighbor so cliff faces remain solid & watertight (no hollow world below surface)
      const minN = Math.min(getH(x - 1, z), getH(x + 1, z), getH(x, z - 1), getH(x, z + 1));
      const fillFrom = Math.min(minN - 1, h - 3, SEA_LEVEL - 2);

      for (let y = Math.max(MIN_Y, fillFrom); y <= h; y++) {
        if (y === h) {
          if (h <= SEA_LEVEL - 1) {
            setBlock(x, y, z, rnd > 0.62 ? B.GRAVEL : B.SAND);
          } else if (h === SEA_LEVEL) {
            setBlock(x, y, z, slope >= 2 ? B.GRAVEL : rnd > 0.25 ? B.SAND : B.GRAVEL);
          } else if (h >= 21 || (biome === 'alpine' && h >= 17 && slope <= 2)) {
            setBlock(x, y, z, B.SNOW);
          } else if (h >= 19 && slope <= 1 && biome === 'alpine') {
            setBlock(x, y, z, B.SNOW_GRASS);
          } else if (slope >= 3 || (h >= 15 && biome === 'alpine')) {
            setBlock(x, y, z, rnd > 0.72 ? B.ANDESITE : rnd < 0.14 ? B.GRANITE : B.STONE);
          } else if (slope === 2 && h >= 11) {
            setBlock(x, y, z, rnd > 0.55 ? B.STONE : B.MOSS_STONE);
          } else if (biome === 'cherry' && h >= 8) {
            setBlock(x, y, z, B.CHERRY_GRASS);
          } else if (biome === 'meadow') {
            setBlock(x, y, z, rnd > 0.48 ? B.MEADOW_GRASS : B.GRASS);
          } else {
            setBlock(x, y, z, B.GRASS);
          }
        } else if (y >= h - 2 && h > SEA_LEVEL && h < 18 && slope <= 2) {
          setBlock(x, y, z, B.DIRT);
        } else if (h <= SEA_LEVEL && y >= h - 1) {
          setBlock(x, y, z, B.SAND);
        } else {
          setBlock(x, y, z, rnd > 0.82 ? B.ANDESITE : rnd < 0.08 ? B.GRANITE : B.STONE);
        }
      }

      // Fill water to SEA_LEVEL
      if (h < SEA_LEVEL) {
        for (let y = h + 1; y <= SEA_LEVEL; y++) {
          setBlock(x, y, z, B.WATER);
        }
      }
    }
  }

  // --- Place Biome-Authentic Trees (Oak, Birch, Spruce, Cherry Blossom) ---
  function setLeafIfAir(x, y, z, id) {
    if (getBlock(x, y, z) === B.AIR) setBlock(x, y, z, id);
  }

  function placeOak(tx, th, tz) {
    const trunkH = 4 + (hash2(tx, tz) > 0.55 ? 1 : 0);
    for (let y = 1; y <= trunkH; y++) setBlock(tx, th + y, tz, B.OAK_LOG);
    const top = th + trunkH;
    for (let dy = -2; dy <= -1; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash2(tx + dx, tz + dz + dy) > 0.45) continue;
          setLeafIfAir(tx + dx, top + dy, tz + dz, B.OAK_LEAVES);
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) === 1 && Math.abs(dz) === 1 && hash2(tx + dx + 5, tz + dz) > 0.55) continue;
        setLeafIfAir(tx + dx, top, tz + dz, B.OAK_LEAVES);
      }
    }
    setLeafIfAir(tx, top + 1, tz, B.OAK_LEAVES);
    setLeafIfAir(tx + 1, top + 1, tz, B.OAK_LEAVES);
    setLeafIfAir(tx - 1, top + 1, tz, B.OAK_LEAVES);
    setLeafIfAir(tx, top + 1, tz + 1, B.OAK_LEAVES);
    setLeafIfAir(tx, top + 1, tz - 1, B.OAK_LEAVES);
  }

  function placeBirch(tx, th, tz) {
    const trunkH = 5 + (hash2(tx * 2, tz) > 0.5 ? 1 : 0);
    for (let y = 1; y <= trunkH; y++) setBlock(tx, th + y, tz, B.BIRCH_LOG);
    const top = th + trunkH;
    for (let dy = -2; dy <= -1; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash2(tx + dx + 9, tz + dz) > 0.35) continue;
          setLeafIfAir(tx + dx, top + dy, tz + dz, B.BIRCH_LEAVES);
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) === 1 && Math.abs(dz) === 1 && dyRand(tx + dx, tz + dz) > 0.5) continue;
        setLeafIfAir(tx + dx, top, tz + dz, B.BIRCH_LEAVES);
      }
    }
    setLeafIfAir(tx, top + 1, tz, B.BIRCH_LEAVES);
    setLeafIfAir(tx + 1, top + 1, tz, B.BIRCH_LEAVES);
    setLeafIfAir(tx - 1, top + 1, tz, B.BIRCH_LEAVES);
    setLeafIfAir(tx, top + 1, tz + 1, B.BIRCH_LEAVES);
    setLeafIfAir(tx, top + 1, tz - 1, B.BIRCH_LEAVES);
  }
  const dyRand = (a, b) => hash2(a * 7 + 13, b * 11 - 3);

  function placeSpruce(tx, th, tz) {
    const trunkH = 6 + Math.floor(hash2(tx * 5, tz * 3) * 3);
    for (let y = 1; y <= trunkH; y++) setBlock(tx, th + y, tz, B.SPRUCE_LOG);
    for (let y = 2; y <= trunkH + 1; y++) {
      const layer = y - 2;
      const r = y === trunkH + 1 ? 0 : y === trunkH ? 1 : (layer % 2 === 0 ? 2 : 1);
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (r >= 2 && Math.abs(dx) === r && Math.abs(dz) === r) continue;
          setLeafIfAir(tx + dx, th + y, tz + dz, B.SPRUCE_LEAVES);
        }
      }
    }
    setLeafIfAir(tx, th + trunkH + 2, tz, B.SPRUCE_LEAVES);
  }

  function placeCherry(tx, th, tz) {
    const trunkH = 4 + (hash2(tx, tz * 3) > 0.45 ? 1 : 0);
    const leanX = hash2(tx + 5, tz) > 0.5 ? 1 : -1;
    const leanZ = hash2(tx, tz + 9) > 0.5 ? 1 : -1;
    for (let y = 1; y <= trunkH; y++) setBlock(tx, th + y, tz, B.CHERRY_LOG);
    // Iconic crooked cherry branch extending outward
    const bx = tx + leanX;
    const bz = tz + (hash2(tx, tz) > 0.65 ? leanZ : 0);
    setBlock(bx, th + trunkH, bz, B.CHERRY_LOG);
    setBlock(bx + leanX, th + trunkH + 1, bz, B.CHERRY_LOG);

    const drawCloud = (cx, cy, cz, rad) => {
      for (let dy = -1; dy <= 1; dy++) {
        const rr = dy === 1 ? rad - 1 : rad;
        for (let dx = -rr; dx <= rr; dx++) {
          for (let dz = -rr; dz <= rr; dz++) {
            if (Math.abs(dx) === rr && Math.abs(dz) === rr && hash2(cx + dx, cz + dz) > 0.45) continue;
            setLeafIfAir(cx + dx, cy + dy, cz + dz, B.CHERRY_LEAVES);
            if (dy === -1 && hash2(cx + dx * 3, cz + dz * 5) > 0.72) {
              cherryCanopySpots.push([cx + dx, cy - 1, cz + dz]);
            }
          }
        }
      }
    };
    drawCloud(tx, th + trunkH + 1, tz, 2);
    drawCloud(bx + leanX, th + trunkH + 2, bz, 2);
  }

  // Scatter trees & wildflowers with clear spacing around the central camera vantage
  for (let x = -RADIUS + 3; x <= RADIUS - 3; x += 2) {
    for (let z = -RADIUS + 3; z <= RADIUS - 3; z += 2) {
      const dist = Math.hypot(x, z);
      if (dist < 11) continue; // Keep camera vantage open and panoramic
      const tx = x + (hash2(x, z + 3) > 0.5 ? 1 : 0);
      const tz = z + (hash2(x + 7, z) > 0.5 ? 1 : 0);
      const h = getH(tx, tz);
      const ground = getBlock(tx, h, tz);
      const slope = Math.max(
        Math.abs(getH(tx - 1, tz) - h),
        Math.abs(getH(tx + 1, tz) - h),
        Math.abs(getH(tx, tz - 1) - h),
        Math.abs(getH(tx, tz + 1) - h)
      );
      if (slope > 1 || h <= SEA_LEVEL) continue;
      const biome = getBiome(tx, tz);
      const r = hash2(tx * 13 + 7, tz * 17 - 11);

      if (biome === 'cherry' && ground === B.CHERRY_GRASS && r > 0.79) {
        placeCherry(tx, h, tz);
      } else if (biome === 'alpine' && (ground === B.GRASS || ground === B.SNOW_GRASS) && h <= 17 && r > 0.78) {
        placeSpruce(tx, h, tz);
      } else if (biome === 'taiga' && ground === B.GRASS && r > 0.72) {
        if (r > 0.86) placeBirch(tx, h, tz);
        else placeSpruce(tx, h, tz);
      } else if (biome === 'meadow' && (ground === B.GRASS || ground === B.MEADOW_GRASS) && r > 0.85) {
        if (r > 0.94) placeBirch(tx, h, tz);
        else placeOak(tx, h, tz);
      }
    }
  }

  // Scatter tall grass, flowers, and riverbank sugar cane
  for (let x = -RADIUS + 2; x <= RADIUS - 2; x++) {
    for (let z = -RADIUS + 2; z <= RADIUS - 2; z++) {
      const h = getH(x, z);
      const ground = getBlock(x, h, z);
      if (getBlock(x, h + 1, z) !== B.AIR) continue;
      const r = hash2(x * 23 + 3, z * 29 - 7);

      if (ground === B.SAND && h === SEA_LEVEL) {
        const adjWater =
          getBlock(x - 1, SEA_LEVEL, z) === B.WATER ||
          getBlock(x + 1, SEA_LEVEL, z) === B.WATER ||
          getBlock(x, SEA_LEVEL, z - 1) === B.WATER ||
          getBlock(x, SEA_LEVEL, z + 1) === B.WATER;
        if (adjWater && r > 0.91) {
          const ch = 2 + Math.floor(hash2(x + 5, z) * 2);
          for (let cy = 1; cy <= ch; cy++) plants.push([x, h + cy, z, T.SUGAR_CANE]);
        }
        continue;
      }

      if (ground !== B.GRASS && ground !== B.MEADOW_GRASS && ground !== B.CHERRY_GRASS) continue;
      if (r > 0.74) {
        let tile = T.TALL_GRASS;
        if (r > 0.975) tile = T.POPPY;
        else if (r > 0.952) tile = T.DANDELION;
        else if (r > 0.93) tile = T.DAISY;
        plants.push([x, h + 1, z, tile]);
      }
    }
  }

  // --- Helper: push quads into typed buffers with authentic Minecraft face shade & corner AO ---
  const FACES = [
    // +Y top
    {
      n: [0, 1, 0],
      shade: 1.0,
      tint: [1.03, 1.01, 0.96],
      verts: [
        [0, 1, 1, 0, 0],
        [1, 1, 1, 1, 0],
        [1, 1, 0, 1, 1],
        [0, 1, 0, 0, 1],
      ],
    },
    // -Y bottom
    {
      n: [0, -1, 0],
      shade: 0.48,
      tint: [0.92, 0.96, 1.05],
      verts: [
        [0, 0, 0, 0, 0],
        [1, 0, 0, 1, 0],
        [1, 0, 1, 1, 1],
        [0, 0, 1, 0, 1],
      ],
    },
    // -Z north
    {
      n: [0, 0, -1],
      shade: 0.84,
      tint: [1.04, 1.01, 0.95], // warm sunward face
      verts: [
        [1, 0, 0, 0, 0],
        [0, 0, 0, 1, 0],
        [0, 1, 0, 1, 1],
        [1, 1, 0, 0, 1],
      ],
    },
    // +Z south
    {
      n: [0, 0, 1],
      shade: 0.78,
      tint: [0.95, 0.98, 1.03],
      verts: [
        [0, 0, 1, 0, 0],
        [1, 0, 1, 1, 0],
        [1, 1, 1, 1, 1],
        [0, 1, 1, 0, 1],
      ],
    },
    // +X east
    {
      n: [1, 0, 0],
      shade: 0.72,
      tint: [1.03, 1.0, 0.96],
      verts: [
        [1, 0, 1, 0, 0],
        [1, 0, 0, 1, 0],
        [1, 1, 0, 1, 1],
        [1, 1, 1, 0, 1],
      ],
    },
    // -X west
    {
      n: [-1, 0, 0],
      shade: 0.62,
      tint: [0.92, 0.96, 1.05], // cool sky-shaded face
      verts: [
        [0, 0, 0, 0, 0],
        [0, 0, 1, 1, 0],
        [0, 1, 1, 1, 1],
        [0, 1, 0, 0, 1],
      ],
    },
  ];

  const AO_CURVE = [0.54, 0.73, 0.87, 1.0];

  function createBuilder() {
    const pos = [];
    const uv = [];
    const col = [];
    const index = [];
    let vertCount = 0;

    const epsU = 0.0022;
    const epsV = 0.0044;

    function pushQuad(v0, v1, v2, v3, tile, c0, c1, c2, c3, flip) {
      const [tc, tr] = tile;
      const uMin = tc / COLS + epsU;
      const uMax = (tc + 1) / COLS - epsU;
      const vMax = 1 - tr / ROWS - epsV;
      const vMin = 1 - (tr + 1) / ROWS + epsV;

      const pts = [v0, v1, v2, v3];
      const colors = [c0, c1, c2, c3];
      for (let i = 0; i < 4; i++) {
        pos.push(pts[i][0], pts[i][1], pts[i][2]);
        uv.push(pts[i][3] === 0 ? uMin : uMax, pts[i][4] === 0 ? vMin : vMax);
        col.push(colors[i][0], colors[i][1], colors[i][2]);
      }
      if (flip) {
        index.push(
          vertCount, vertCount + 1, vertCount + 2,
          vertCount, vertCount + 2, vertCount + 3
        );
      } else {
        index.push(
          vertCount + 1, vertCount + 2, vertCount + 3,
          vertCount + 1, vertCount + 3, vertCount
        );
      }
      vertCount += 4;
    }

    function toGeometry() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(index);
      geo.computeBoundingSphere();
      return geo;
    }

    return { pushQuad, toGeometry };
  }

  function tileForFace(id, faceIdx) {
    switch (id) {
      case B.GRASS:
        return faceIdx === 0 ? T.GRASS_TOP : faceIdx === 1 ? T.DIRT : T.GRASS_SIDE;
      case B.MEADOW_GRASS:
        return faceIdx === 0 ? T.MEADOW_GRASS_TOP : faceIdx === 1 ? T.DIRT : T.GRASS_SIDE;
      case B.CHERRY_GRASS:
        return faceIdx === 0 ? T.CHERRY_GRASS_TOP : faceIdx === 1 ? T.DIRT : T.GRASS_SIDE;
      case B.SNOW_GRASS:
        return faceIdx === 0 ? T.SNOW : faceIdx === 1 ? T.DIRT : T.SNOW_GRASS_SIDE;
      case B.DIRT: return T.DIRT;
      case B.STONE: return T.STONE;
      case B.GRANITE: return T.GRANITE;
      case B.ANDESITE: return T.ANDESITE;
      case B.GRAVEL: return T.GRAVEL;
      case B.SAND: return T.SAND;
      case B.SNOW: return T.SNOW;
      case B.MOSS_STONE: return T.MOSS_STONE;
      case B.OAK_LOG: return faceIdx <= 1 ? T.OAK_LOG_TOP : T.OAK_LOG_SIDE;
      case B.BIRCH_LOG: return faceIdx <= 1 ? T.OAK_LOG_TOP : T.BIRCH_LOG_SIDE;
      case B.SPRUCE_LOG: return faceIdx <= 1 ? T.OAK_LOG_TOP : T.SPRUCE_LOG_SIDE;
      case B.CHERRY_LOG: return faceIdx <= 1 ? T.OAK_LOG_TOP : T.CHERRY_LOG_SIDE;
      case B.OAK_LEAVES: return T.OAK_LEAVES;
      case B.BIRCH_LEAVES: return T.BIRCH_LEAVES;
      case B.SPRUCE_LEAVES: return T.SPRUCE_LEAVES;
      case B.CHERRY_LEAVES: return T.CHERRY_LEAVES;
      default: return T.STONE;
    }
  }

  function vertexAo(x, y, z, n, v) {
    const ax = x + n[0];
    const ay = y + n[1];
    const az = z + n[2];
    let s1x = 0, s1y = 0, s1z = 0;
    let s2x = 0, s2y = 0, s2z = 0;
    let first = true;
    if (n[0] === 0) {
      const dx = v[0] === 1 ? 1 : -1;
      if (first) { s1x = dx; first = false; } else s2x = dx;
    }
    if (n[1] === 0) {
      const dy = v[1] === 1 ? 1 : -1;
      if (first) { s1y = dy; first = false; } else s2y = dy;
    }
    if (n[2] === 0) {
      const dz = v[2] === 1 ? 1 : -1;
      if (first) { s1z = dz; first = false; } else s2z = dz;
    }
    const side1 = isOpaque(getBlock(ax + s1x, ay + s1y, az + s1z)) ? 1 : 0;
    const side2 = isOpaque(getBlock(ax + s2x, ay + s2y, az + s2z)) ? 1 : 0;
    if (side1 && side2) return AO_CURVE[0];
    const corner = isOpaque(getBlock(ax + s1x + s2x, ay + s1y + s2y, az + s1z + s2z)) ? 1 : 0;
    return AO_CURVE[3 - (side1 + side2 + corner)];
  }

  const opaqueBuilder = createBuilder();
  const cutoutBuilder = createBuilder();

  // Emit ONLY exposed faces across the entire 113x113 world
  for (let y = MIN_Y; y <= MAX_Y; y++) {
    for (let x = -RADIUS; x <= RADIUS; x++) {
      for (let z = -RADIUS; z <= RADIUS; z++) {
        const id = getBlock(x, y, z);
        if (id === B.AIR || id === B.WATER) continue;

        const leaf = isLeaf(id);
        const builder = leaf ? cutoutBuilder : opaqueBuilder;

        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const neighbor = getBlock(x + f.n[0], y + f.n[1], z + f.n[2]);
          if (isOpaque(neighbor)) continue;
          // Inside leaf clusters skip redundant leaf-to-leaf faces on interior when far
          if (leaf && neighbor === id && (x + y + z) % 2 === 0) continue;

          const tile = tileForFace(id, fi);
          const aoVals = [0, 0, 0, 0];
          const colors = [[], [], [], []];
          const pts = [[], [], [], []];

          // Slight natural brightness variation on foliage
          const leafJitter = leaf ? 0.94 + hash2(x + y * 3, z - y * 5) * 0.12 : 1.0;

          for (let vi = 0; vi < 4; vi++) {
            const vd = f.verts[vi];
            pts[vi] = [x + vd[0], y + vd[1], z + vd[2], vd[3], vd[4]];
            const ao = leaf ? 0.9 + 0.1 * vertexAo(x, y, z, f.n, vd) : vertexAo(x, y, z, f.n, vd);
            aoVals[vi] = ao;
            const lum = f.shade * ao * leafJitter;
            colors[vi] = [
              Math.min(1, lum * f.tint[0]),
              Math.min(1, lum * f.tint[1]),
              Math.min(1, lum * f.tint[2]),
            ];
          }
          // Flip quad diagonal to match Minecraft's smooth AO triangulation
          const flip = aoVals[0] + aoVals[2] >= aoVals[1] + aoVals[3];
          builder.pushQuad(pts[0], pts[1], pts[2], pts[3], tile, colors[0], colors[1], colors[2], colors[3], flip);
        }
      }
    }
  }

  // Add crossed wildflower / tall grass / sugar cane quads into cutout mesh
  for (let i = 0; i < plants.length; i++) {
    const [px, py, pz, tile] = plants[i];
    const shade = 0.88 + hash2(px, pz) * 0.14;
    const c = [shade * 1.02, shade * 1.01, shade * 0.96];
    const p0 = 0.15;
    const p1 = 0.85;
    cutoutBuilder.pushQuad(
      [px + p0, py, pz + p0, 0, 0],
      [px + p1, py, pz + p1, 1, 0],
      [px + p1, py + 1, pz + p1, 1, 1],
      [px + p0, py + 1, pz + p0, 0, 1],
      tile, c, c, c, c, true
    );
    cutoutBuilder.pushQuad(
      [px + p0, py, pz + p1, 0, 0],
      [px + p1, py, pz + p0, 1, 0],
      [px + p1, py + 1, pz + p0, 1, 1],
      [px + p0, py + 1, pz + p1, 0, 1],
      tile, c, c, c, c, true
    );
  }

  const opaqueMesh = new THREE.Mesh(
    opaqueBuilder.toGeometry(),
    new THREE.MeshBasicMaterial({ map: atlasTex, vertexColors: true })
  );
  opaqueMesh.matrixAutoUpdate = false;
  opaqueMesh.updateMatrix();
  scene.add(opaqueMesh);

  const cutoutMesh = new THREE.Mesh(
    cutoutBuilder.toGeometry(),
    new THREE.MeshBasicMaterial({
      map: atlasTex,
      vertexColors: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    })
  );
  cutoutMesh.matrixAutoUpdate = false;
  cutoutMesh.updateMatrix();
  scene.add(cutoutMesh);

  // --- Shimmering Transparent Bedrock Water Plane (14/16 block top height) ---
  const waterSpan = RADIUS * 2 + 24;
  texWater.repeat.set(waterSpan * 0.45, waterSpan * 0.45);
  const waterGeo = new THREE.PlaneGeometry(waterSpan, waterSpan);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(
    waterGeo,
    new THREE.MeshBasicMaterial({
      map: texWater,
      color: '#76b9ff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  waterMesh.position.y = SEA_LEVEL + 0.875;
  waterMesh.renderOrder = 2;
  waterMesh.matrixAutoUpdate = false;
  waterMesh.updateMatrix();
  scene.add(waterMesh);

  // --- Authentic Bedrock Flat 3D Extruded Cloud Layer (1 single draw call, seamless wrap!) ---
  const CLOUD_PX = 12; // periodic repeat length in cloud cells
  const CLOUD_REPS_X = 4; // covers [-2*PERIOD, +2*PERIOD] for seamless infinite drift
  const CLOUD_GRID_X = CLOUD_PX * CLOUD_REPS_X;
  const CLOUD_GRID_Z = 28;
  const CLOUD_SCALE = 6.2; // wide blocky Minecraft clouds
  const CLOUD_PERIOD = CLOUD_PX * CLOUD_SCALE; // 74.4 units
  const CLOUD_Y = 33.5; // grazes high snowy peaks just like real Minecraft Bedrock
  const CLOUD_H = 1.9;
  const cloudTile = new Uint8Array(CLOUD_PX * CLOUD_PX);
  const cNoise = createPerlin(314159);
  const tileAt = (cx, cz) => {
    const wx = ((cx % CLOUD_PX) + CLOUD_PX) % CLOUD_PX;
    const wz = ((cz % CLOUD_PX) + CLOUD_PX) % CLOUD_PX;
    return cloudTile[wx * CLOUD_PX + wz];
  };
  for (let cx = 0; cx < CLOUD_PX; cx++) {
    for (let cz = 0; cz < CLOUD_PX; cz++) {
      // Sample on a torus so every tile edge wraps with zero seams
      const a = (cx / CLOUD_PX) * Math.PI * 2;
      const b = (cz / CLOUD_PX) * Math.PI * 2;
      const v =
        cNoise.noise2(Math.cos(a) * 1.15 + 3.1, Math.sin(a) * 1.15 + Math.cos(b) * 1.15) * 0.65 +
        cNoise.noise2(Math.sin(b) * 1.4 - 2.3, Math.cos(a) * 0.8 + Math.sin(a) * 0.8) * 0.35;
      cloudTile[cx * CLOUD_PX + cz] = v > 0.06 ? 1 : 0;
    }
  }

  const cPos = [];
  const cCol = [];
  const cIndex = [];
  let cVerts = 0;
  const pushCloudQuad = (p0, p1, p2, p3, shadeRGB) => {
    const pts = [p0, p1, p2, p3];
    for (let i = 0; i < 4; i++) {
      cPos.push(pts[i][0], pts[i][1], pts[i][2]);
      cCol.push(shadeRGB[0], shadeRGB[1], shadeRGB[2]);
    }
    cIndex.push(cVerts, cVerts + 1, cVerts + 2, cVerts, cVerts + 2, cVerts + 3);
    cVerts += 4;
  };
  const halfSpanX = (CLOUD_GRID_X * CLOUD_SCALE) / 2;
  const halfSpanZ = (CLOUD_GRID_Z * CLOUD_SCALE) / 2;
  for (let cx = 0; cx < CLOUD_GRID_X; cx++) {
    for (let cz = 0; cz < CLOUD_GRID_Z; cz++) {
      if (!tileAt(cx, cz)) continue;
      const x0 = cx * CLOUD_SCALE - halfSpanX;
      const x1 = x0 + CLOUD_SCALE;
      const z0 = cz * CLOUD_SCALE - halfSpanZ;
      const z1 = z0 + CLOUD_SCALE;
      // Top bright white & authentic Bedrock cool-blue underside
      pushCloudQuad([x0, CLOUD_H, z1], [x1, CLOUD_H, z1], [x1, CLOUD_H, z0], [x0, CLOUD_H, z0], [1, 1, 1]);
      pushCloudQuad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0.84, 0.9, 0.98]);
      if (!tileAt(cx, cz - 1)) {
        pushCloudQuad([x1, 0, z0], [x0, 0, z0], [x0, CLOUD_H, z0], [x1, CLOUD_H, z0], [0.95, 0.96, 1]);
      }
      if (!tileAt(cx, cz + 1)) {
        pushCloudQuad([x0, 0, z1], [x1, 0, z1], [x1, CLOUD_H, z1], [x0, CLOUD_H, z1], [0.91, 0.94, 0.99]);
      }
      if (!tileAt(cx + 1, cz)) {
        pushCloudQuad([x1, 0, z1], [x1, 0, z0], [x1, CLOUD_H, z0], [x1, CLOUD_H, z1], [0.93, 0.95, 1]);
      }
      if (!tileAt(cx - 1, cz)) {
        pushCloudQuad([x0, 0, z0], [x0, 0, z1], [x0, CLOUD_H, z1], [x0, CLOUD_H, z0], [0.87, 0.91, 0.97]);
      }
    }
  }
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  cloudGeo.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
  cloudGeo.setIndex(cIndex);
  cloudGeo.computeBoundingSphere();

  const cloudGroup = new THREE.Mesh(
    cloudGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      fog: true,
      depthWrite: false,
    })
  );
  cloudGroup.position.y = CLOUD_Y;
  cloudGroup.renderOrder = 3;
  scene.add(cloudGroup);

  // --- Gentle Drifting Cherry Blossom Petals (1 single Points draw call) ---
  const PETAL_COUNT = Math.min(90, Math.max(24, cherryCanopySpots.length));
  const petalPositions = new Float32Array(PETAL_COUNT * 3);
  const petalMeta = [];
  if (cherryCanopySpots.length > 0) {
    for (let i = 0; i < PETAL_COUNT; i++) {
      const pick = cherryCanopySpots[Math.floor(hash2(i, 71) * cherryCanopySpots.length)];
      petalPositions[i * 3] = pick[0] + (hash2(i, 11) - 0.5) * 4;
      petalPositions[i * 3 + 1] = pick[1] - hash2(i, 17) * 5;
      petalPositions[i * 3 + 2] = pick[2] + (hash2(i, 23) - 0.5) * 4;
      petalMeta.push({
        baseX: pick[0],
        baseY: pick[1],
        baseZ: pick[2],
        speed: 0.45 + hash2(i, 41) * 0.5,
        phase: hash2(i, 59) * Math.PI * 2,
      });
    }
  }
  const petalGeo = new THREE.BufferGeometry();
  const petalAttr = new THREE.BufferAttribute(petalPositions, 3);
  petalGeo.setAttribute('position', petalAttr);
  const petalMat = new THREE.PointsMaterial({
    color: '#f7bdd4',
    size: 0.28,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
  });
  const petalPoints = new THREE.Points(petalGeo, petalMat);
  petalPoints.frustumCulled = false;
  if (cherryCanopySpots.length > 0) scene.add(petalPoints);

  // --- Authentic Minecraft Bedrock Main-Menu Camera ---
  // Stationary scenic vantage point rotating steadily 360° clockwise with a gentle downward tilt
  const camOriginY = Math.max(getH(0, 0), SEA_LEVEL) + 12.5;
  camera.position.set(0, camOriginY, 0);
  const fixedPitch = -0.11; // subtle horizon angle framing sky, sun, clouds & valley peaks
  const startYaw = 0.72; // opens framing the shimmering valley, cherry ridge & snowy peaks
  const yawSpeed = 0.044; // calm ~143s per full 360° revolution

  const PANO_TIME_KEY = 'bedrocklab_pano_t';
  let elapsed = 0;
  try {
    const saved = parseFloat(sessionStorage.getItem(PANO_TIME_KEY) || '0');
    if (Number.isFinite(saved) && saved >= 0) elapsed = saved;
  } catch {
    elapsed = 0;
  }
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(PANO_TIME_KEY, String(elapsed));
    } catch {
      /* ignore storage errors */
    }
  });

  function updateCamera(t) {
    const yaw = startYaw + t * yawSpeed;
    const lookX = Math.sin(yaw) * Math.cos(fixedPitch) * 32;
    const lookY = camOriginY + Math.sin(fixedPitch) * 32;
    const lookZ = -Math.cos(yaw) * Math.cos(fixedPitch) * 32;
    camera.lookAt(lookX, lookY, lookZ);
  }

  function updateWorld(dt) {
    elapsed += dt;
    updateCamera(elapsed);

    // Subtle crisp water drift
    texWater.offset.x = (elapsed * 0.045) % 1;
    texWater.offset.y = (elapsed * 0.025) % 1;

    // Seamless infinite cloud drift (repeats identically every CLOUD_PERIOD units)
    cloudGroup.position.x = (elapsed * 0.85) % CLOUD_PERIOD;

    // Drifting cherry blossom petals
    if (cherryCanopySpots.length > 0) {
      for (let i = 0; i < PETAL_COUNT; i++) {
        const m = petalMeta[i];
        const i3 = i * 3;
        petalPositions[i3 + 1] -= dt * m.speed;
        petalPositions[i3] += Math.sin(elapsed * 1.1 + m.phase) * dt * 0.45 + dt * 0.25;
        if (petalPositions[i3 + 1] < SEA_LEVEL + 1.5) {
          petalPositions[i3] = m.baseX + (Math.sin(elapsed + i) * 1.5);
          petalPositions[i3 + 1] = m.baseY;
          petalPositions[i3 + 2] = m.baseZ + (Math.cos(elapsed + i) * 1.5);
        }
      }
      petalAttr.needsUpdate = true;
    }
  }

  let resizeTimer = 0;
  window.addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        camera.fov = computeFov();
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(computeDpr());
        renderer.setSize(w, h);
      }, 120);
    },
    { passive: true }
  );

  // Respect prefers-reduced-motion: draw one crisp panoramic frame
  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  updateCamera(elapsed);
  renderer.render(scene, camera);
  if (reduced) return;

  let frameId = 0;
  let lastTime = performance.now();
  let paused = document.hidden;

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 100);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 90);
      }
    };
    frameId = window.setTimeout(poll, 6);
  }

  function tick(now) {
    if (paused) return;
    const t = typeof now === 'number' ? now : performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (t - lastTime) / 1000));
    lastTime = t;
    updateWorld(dt);
    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(() => tick(performance.now()));
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    if (!paused) {
      lastTime = performance.now();
      if (isSoftwareGl) afterDraw(() => tick(performance.now()));
      else frameId = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    }
  });

  if (isSoftwareGl) afterDraw(() => tick(performance.now()));
  else frameId = requestAnimationFrame(tick);
}

// --- Shared Header Menu, Home Interactive Widgets & Seamless Zero-Blur Router ---
const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const ROUTE_ORDER = ['/', '/downloads', '/guides', '/tools', '/wikis'];
const ROUTE_FILES = {
  '/': '/index.html',
  '/downloads': '/downloads.html',
  '/guides': '/guides.html',
  '/tools': '/tools.html',
  '/wikis': '/wikis.html',
};

function stripBase(pathname) {
  if (BASE_PATH && (pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`))) {
    return pathname.slice(BASE_PATH.length) || '/';
  }
  return pathname || '/';
}

function withBase(route) {
  if (!BASE_PATH) return route;
  return route === '/' ? `${BASE_PATH}/` : `${BASE_PATH}${route}`;
}
const INSTALL_GUIDES = {
  android: [
    {
      title: 'Download the .mcaddon file',
      html: 'Save the add-on file using your phone browser.',
    },
    {
      title: 'Open it in Files',
      html: 'Go to <strong>Files &rarr; Downloads</strong> and tap it. If it ends with <code>.zip</code>, rename it to <code>.mcaddon</code>.',
    },
    {
      title: 'Open with Minecraft',
      html: 'Pick <strong>Minecraft</strong> so it imports both packs automatically.',
    },
    {
      title: 'Activate BOTH packs',
      html: 'Edit your world (pencil icon) and turn ON the pack under <strong>Behavior</strong> and <strong>Resource Packs</strong>.',
    },
    {
      title: 'Press Play',
      html: 'Enter your world and use the new items in crafting or creative mode.',
    },
  ],
  ios: [
    {
      title: 'Download in Safari',
      html: 'Tap download and check the blue arrow in Safari&rsquo;s address bar.',
    },
    {
      title: 'Open Apple Files',
      html: 'Find the <code>.mcaddon</code> file inside your <strong>Downloads</strong> folder.',
    },
    {
      title: 'Share to Minecraft',
      html: 'Tap the file. If it shows a blank preview, tap <strong>Share &rarr; Minecraft</strong>.',
    },
    {
      title: 'Wait for import banner',
      html: 'Wait until you see <em>Successfully imported</em> at the top of the screen.',
    },
    {
      title: 'Turn ON both packs',
      html: 'Edit your world and enable <strong>both</strong> Behavior and Resource Packs.',
    },
  ],
  windows: [
    {
      title: 'Download the file',
      html: 'Save the <code>.mcaddon</code> file to your <strong>Downloads</strong> folder.',
    },
    {
      title: 'Double-click it',
      html: 'Minecraft for Windows launches and imports both packs automatically.',
    },
    {
      title: 'Edit your world',
      html: 'Click <strong>Play</strong>, then click the <strong>pencil icon</strong> on your world.',
    },
    {
      title: 'Activate both packs',
      html: 'Click <strong>Activate</strong> in both <strong>Behavior</strong> and <strong>Resource Packs</strong>.',
    },
    {
      title: 'Jump in',
      html: 'Press <strong>Play</strong> to explore with your new add-on.',
    },
  ],
};

const CHECKER_ANSWERS = {
  mobile: {
    yes: true,
    title: 'You need Add-ons!',
    body: 'Phones and tablets run Bedrock Edition. Just tap any <code>.mcaddon</code> file to import straight into Minecraft.',
  },
  console: {
    yes: true,
    title: 'You need Add-ons!',
    body: 'Xbox, PlayStation, and Switch run Bedrock Edition. Use Realms or join a phone/PC host.',
  },
  'win-bedrock': {
    yes: true,
    title: 'You need Add-ons!',
    body: 'Minecraft for Windows is Bedrock Edition. Double-click any <code>.mcaddon</code> file to import it.',
  },
  java: {
    yes: false,
    title: 'You need Mods, not Add-ons.',
    body: 'Java Edition uses <code>.jar</code> files with Fabric or Forge. Bedrock add-ons do not run in Java.',
  },
};

function initHomeWidgets(root = document) {
  const stepsEl = root.querySelector('#install-steps');
  const panelEl = root.querySelector('#steps-panel');
  const devBtns = root.querySelectorAll('.device-btn');

  if (stepsEl && devBtns.length) {
    const renderSteps = (key) => {
      const list = INSTALL_GUIDES[key] || INSTALL_GUIDES.android;
      stepsEl.innerHTML = '';
      list.forEach((step, idx) => {
        const li = document.createElement('li');
        li.className = 'step-item';
        const num = document.createElement('div');
        num.className = 'step-num';
        num.textContent = `${idx + 1}.`;
        const wrap = document.createElement('div');
        const h = document.createElement('div');
        h.className = 'step-title';
        h.textContent = step.title;
        const p = document.createElement('p');
        p.className = 'step-text';
        p.innerHTML = step.html;
        wrap.appendChild(h);
        wrap.appendChild(p);
        li.appendChild(num);
        li.appendChild(wrap);
        stepsEl.appendChild(li);
      });
      if (panelEl) panelEl.setAttribute('aria-labelledby', `tab-${key}`);
    };

    renderSteps('android');
    devBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-device');
        devBtns.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
        renderSteps(k);
      });
    });
  }

  const resultEl = root.querySelector('#checker-result');
  const chkBtns = root.querySelectorAll('.checker-btn');
  if (resultEl && chkBtns.length) {
    chkBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const info = CHECKER_ANSWERS[btn.getAttribute('data-check')];
        if (!info) return;
        chkBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        resultEl.classList.toggle('is-yes', info.yes);
        resultEl.classList.toggle('is-no', !info.yes);
        resultEl.innerHTML = `<strong>${info.title}</strong>${info.body}`;
      });
    });
  }
}

function normalizeRoute(href) {
  try {
    const u = new URL(href, window.location.href);
    const cleaned = stripBase(u.pathname).replace(/\/+$/, '') || '/';
    const withoutExt = cleaned.replace(/\.html$/i, '');
    if (withoutExt === '' || withoutExt === '/index') return '/';
    return ROUTE_ORDER.includes(withoutExt) ? withoutExt : null;
  } catch {
    return null;
  }
}

function closeMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  const toggle = document.getElementById('menu-toggle');
  if (menu) menu.classList.remove('is-open');
  if (toggle) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open navigation menu');
  }
}

function updateActiveNav(route) {
  document.querySelectorAll('.nav-links a, .mobile-menu a').forEach((a) => {
    const r = normalizeRoute(a.getAttribute('href') || '');
    if (r === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function initHeaderAndRouter() {
  const toggle = document.getElementById('menu-toggle');
  const menu = document.getElementById('mobile-menu');
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const isOpen = menu.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) {
        closeMobileMenu();
        toggle.focus();
      }
    });

    window.addEventListener(
      'resize',
      () => {
        if (window.innerWidth >= 768 && menu.classList.contains('is-open')) {
          closeMobileMenu();
        }
      },
      { passive: true }
    );
  }

  // Ensure crisp chunk-scanner rail exists inside header
  const header = document.querySelector('.site-header');
  let rail = document.getElementById('route-rail');
  if (header && !rail) {
    rail = document.createElement('div');
    rail.id = 'route-rail';
    rail.className = 'route-rail';
    rail.setAttribute('aria-hidden', 'true');
    header.appendChild(rail);
  }

  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pageCache = new Map();

  const snapshotCurrentPage = (route) => {
    const main = document.querySelector('main');
    if (!main) return;
    pageCache.set(route, {
      title: document.title,
      className: main.className,
      id: main.id || 'main-content',
      html: main.innerHTML,
    });
  };

  let currentRoute = normalizeRoute(window.location.href) || '/';
  const canonicalPath = withBase(currentRoute);
  // Hide .html file extension immediately if opened directly via a *.html path
  if (window.location.pathname !== canonicalPath && ROUTE_ORDER.includes(currentRoute)) {
    history.replaceState({ route: currentRoute }, '', canonicalPath + window.location.search + window.location.hash);
  }
  snapshotCurrentPage(currentRoute);

  const loadPage = async (route) => {
    if (pageCache.has(route)) return pageCache.get(route);
    const fileUrl = `${BASE_PATH}${ROUTE_FILES[route] || '/index.html'}`;
    const res = await fetch(fileUrl, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const fetchedMain = doc.querySelector('main');
    if (!fetchedMain) throw new Error('Missing <main>');
    const entry = {
      title: doc.title || 'BedrockLab',
      className: fetchedMain.className || '',
      id: fetchedMain.id || 'main-content',
      html: fetchedMain.innerHTML,
    };
    pageCache.set(route, entry);
    return entry;
  };

  let isNavigating = false;

  const triggerRail = (direction) => {
    if (!rail || reduced) return;
    rail.classList.remove('is-active-forward', 'is-active-back');
    void rail.offsetWidth; // restart animation cleanly
    rail.classList.add(direction === 'back' ? 'is-active-back' : 'is-active-forward');
  };

  const playIncomingBlocks = (main, direction) => {
    if (reduced) return;
    const sections = main.querySelectorAll(':scope > section');
    const cls = direction === 'back' ? 'bl-block-enter-back' : 'bl-block-enter-forward';
    sections.forEach((el, idx) => {
      el.classList.remove('bl-block-enter-forward', 'bl-block-enter-back');
      el.style.animationDelay = `${Math.min(idx * 40, 120)}ms`;
      el.classList.add(cls);
      el.addEventListener(
        'animationend',
        () => {
          el.classList.remove(cls);
          el.style.animationDelay = '';
        },
        { once: true }
      );
    });

    const focal = main.querySelector('.hero-box, .soon-box');
    if (focal) {
      focal.classList.remove('bl-hairline-accent');
      void focal.offsetWidth;
      focal.classList.add('bl-hairline-accent');
    }
  };

  const navigateTo = async (targetRoute, pushHistory = true) => {
    if (isNavigating || targetRoute === currentRoute) return;
    const main = document.querySelector('main');
    if (!main) {
      window.location.href = targetRoute;
      return;
    }

    isNavigating = true;
    closeMobileMenu();

    const fromIdx = Math.max(0, ROUTE_ORDER.indexOf(currentRoute));
    const toIdx = Math.max(0, ROUTE_ORDER.indexOf(targetRoute));
    const direction = toIdx < fromIdx ? 'back' : 'forward';

    triggerRail(direction);
    updateActiveNav(targetRoute);

    // Fetch next HTML in parallel with calm vertical fade-out (zero tilt, zero blur)
    const fetchPromise = loadPage(targetRoute);
    if (!reduced) {
      main.classList.remove('bl-exit-forward', 'bl-exit-back');
      void main.offsetWidth;
      main.classList.add(direction === 'back' ? 'bl-exit-back' : 'bl-exit-forward');
    }

    const waitExit = reduced
      ? Promise.resolve()
      : new Promise((resolve) => setTimeout(resolve, 155));

    try {
      const [entry] = await Promise.all([fetchPromise, waitExit]);
      main.className = entry.className;
      main.id = entry.id;
      main.innerHTML = entry.html;
      document.title = entry.title;
      currentRoute = targetRoute;

      if (pushHistory) {
        history.pushState({ route: targetRoute }, '', withBase(targetRoute));
      }

      window.scrollTo({ top: 0, behavior: 'auto' });
      initHomeWidgets(main);
      playIncomingBlocks(main, direction);
    } catch {
      window.location.href = withBase(targetRoute);
    } finally {
      isNavigating = false;
    }
  };

  // Intercept clicks on internal nav links so the 3D panorama never reloads or blinks
  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === '_blank') return;

    const rawHref = link.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('http') || rawHref.startsWith('mailto:')) {
      return;
    }

    const targetRoute = normalizeRoute(rawHref);
    if (!targetRoute) return;

    if (targetRoute === currentRoute) {
      e.preventDefault();
      closeMobileMenu();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    e.preventDefault();
    navigateTo(targetRoute, true);
  });

  window.addEventListener('popstate', () => {
    const route = normalizeRoute(window.location.href) || '/';
    if (route !== currentRoute) {
      navigateTo(route, false);
    }
  });
}

function boot() {
  initHomeWidgets(document);
  initHeaderAndRouter();
  requestAnimationFrame(() => setTimeout(startPanorama, 0));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
