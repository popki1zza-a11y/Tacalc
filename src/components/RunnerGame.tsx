import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Play,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  announceGamePointReceived,
  playCoinSfx,
  playCrashSfx,
  playJumpSfx,
  playSecretRewardSfx,
  playSlideSfx,
  unlockAudio,
} from '../lib/sound';
import {
  loadBestDistance,
  loadGameScore,
  saveBestDistance,
  saveGameScore,
} from '../lib/storage';
import { SecretBurstOverlay } from './SecretBurstOverlay';

type GamePhase = 'ready' | 'playing' | 'gameover';
type ObstacleKind = 'barrier' | 'overhead' | 'car' | 'bus';
type CoinTier = 10 | 50 | 100;

interface RunnerGameProps {
  sfxMuted: boolean;
  voiceMuted: boolean;
  onExitToCalc: (sessionPoints: number) => void;
  onSessionPointsChange?: (sessionPoints: number) => void;
}

interface ScorePopup {
  id: number;
  amount: number;
  xPct: number;
  yPct: number;
  gold?: boolean;
}

interface ObstacleEntity {
  kind: ObstacleKind;
  lane: number;
  mesh: THREE.Group;
  halfZ: number;
  extraSpeed: number;
}

interface CoinEntity {
  tier: CoinTier;
  lane: number;
  baseY: number;
  mesh: THREE.Group;
  phase: number;
}

interface PedestrianEntity {
  group: THREE.Group;
  baseX: number;
  phase: number;
  walkSpeed: number;
  bobAmp: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

const LANE_WIDTH = 2.65;
const LANE_XS = [-LANE_WIDTH, 0, LANE_WIDTH];
const ROAD_WIDTH = 9.4;
const GRAVITY = 36;
const JUMP_VEL = 13.4;
const SLIDE_DURATION = 0.65;
// Medium playable running speed
const BASE_SPEED = 14.5;
const MAX_SPEED = 24.5;

const _tmpVec = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark city asphalt
  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 1800; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp dashed lane markings between 3 lanes
  ctx.fillStyle = 'rgba(226,232,240,0.65)';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(174, y, 8, 48);
    ctx.fillRect(330, y, 8, 48);
  }

  // Subtle neon esports edge curbs
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(6, 0, 8, 512);
  ctx.fillStyle = '#00E676';
  ctx.fillRect(498, 0, 8, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0C1324';
  ctx.fillRect(0, 0, 128, 256);

  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 4; col++) {
      const hash = (row * 17 + col * 31) % 9;
      if (hash < 4) {
        ctx.fillStyle = hash === 0 ? '#00E676' : hash === 1 ? '#38BDF8' : '#FDE68A';
        ctx.globalAlpha = hash < 2 ? 0.65 : 0.45;
        ctx.fillRect(10 + col * 29, 8 + row * 15, 20, 8);
      }
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

interface RunnerRig {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shadow: THREE.Mesh;
}

function buildRunnerRig(): RunnerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: '#0F1A30',
    roughness: 0.62,
    metalness: 0.15,
  });
  const neonGreenMat = new THREE.MeshStandardMaterial({
    color: '#00E676',
    emissive: '#00E676',
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });
  const neonBlueMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    emissive: '#38BDF8',
    emissiveIntensity: 1.0,
    roughness: 0.22,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#E2A87E', roughness: 0.65 });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#64748B',
    roughness: 0.25,
    metalness: 0.85,
  });

  // Torso jacket + stripe
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.38), jacketMat);
  torso.position.y = 1.24;
  torso.castShadow = true;
  body.add(torso);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.4), neonGreenMat);
  stripe.position.y = 1.38;
  body.add(stripe);

  // Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.2), metalMat);
  pack.position.set(0, 1.28, 0.28);
  body.add(pack);
  const packCore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.04), neonBlueMat);
  packCore.position.set(0, 1.28, 0.39);
  body.add(packCore);

  // Head + visor + headphones
  const head = new THREE.Group();
  head.position.set(0, 1.84, 0);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
  head.add(skull);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.52), jacketMat);
  cap.position.y = 0.16;
  head.add(cap);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.08), neonBlueMat);
  visor.position.set(0, 0.02, -0.23);
  head.add(visor);
  const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), neonGreenMat);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(-0.26, 0.02, 0);
  head.add(cupL);
  const cupR = cupL.clone();
  cupR.position.x = 0.26;
  head.add(cupR);

  // Arms
  const buildArm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.54, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.58, 0.2), jacketMat);
    upper.position.y = -0.26;
    g.add(upper);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), neonBlueMat);
    cuff.position.y = -0.52;
    g.add(cuff);
    return g;
  };
  const armL = buildArm(-0.46);
  const armR = buildArm(0.46);
  body.add(armL, armR);

  // Legs
  const buildLeg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.85, 0);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.68, 0.24), pantsMat);
    limb.position.y = -0.34;
    g.add(limb);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.42), jacketMat);
    shoe.position.set(0, -0.76, -0.07);
    g.add(shoe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.06, 0.44), neonGreenMat);
    sole.position.set(0, -0.82, -0.07);
    g.add(sole);
    return g;
  };
  const legL = buildLeg(-0.18);
  const legR = buildLeg(0.18);
  body.add(legL, legR);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.66, 20),
    new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  return { root, body, armL, armR, legL, legR, shadow };
}

function buildShopFacade(side: -1 | 1, colorHex: string, awningHex: string): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#162033',
    roughness: 0.72,
    metalness: 0.18,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.42,
    roughness: 0.15,
    metalness: 0.65,
  });
  const awningMat = new THREE.MeshStandardMaterial({
    color: awningHex,
    roughness: 0.55,
  });
  const signMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });

  // Main ground-floor shop block
  const block = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 5.2), wallMat);
  block.position.y = 2.1;
  g.add(block);

  // Facing road
  const faceX = side === -1 ? 1.72 : -1.72;
  const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 3.8), glassMat);
  windowMesh.position.set(faceX, 1.35, 0);
  g.add(windowMesh);

  // Awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 4.2), awningMat);
  awning.position.set(faceX + (side === -1 ? 0.42 : -0.42), 2.55, 0);
  awning.rotation.z = side === -1 ? -0.25 : 0.25;
  g.add(awning);

  // Glowing shop sign
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 3.6), signMat);
  sign.position.set(faceX, 3.38, 0);
  g.add(sign);

  return g;
}

function buildPedestrian(shirtColor: string): THREE.Group {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#E2A87E', roughness: 0.68 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.8 });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.22), pantsMat);
  legs.position.y = 0.36;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.56, 0.26), shirtMat);
  torso.position.y = 1.0;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), skinMat);
  head.position.y = 1.46;
  g.add(legs, torso, head);
  return g;
}

function buildObstacle(kind: ObstacleKind): {
  group: THREE.Group;
  halfZ: number;
  extraSpeed: number;
} {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.35,
    metalness: 0.72,
  });

  if (kind === 'barrier') {
    const hazardMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: '#EA580C',
      emissiveIntensity: 0.62,
      roughness: 0.35,
    });
    const postGeo = new THREE.BoxGeometry(0.2, 1.05, 0.2);
    const postL = new THREE.Mesh(postGeo, steelMat);
    postL.position.set(-0.95, 0.525, 0);
    const postR = postL.clone();
    postR.position.x = 0.95;

    const barTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.34, 0.24), hazardMat);
    barTop.position.set(0, 0.92, 0);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 0.08, 0.26),
      new THREE.MeshStandardMaterial({
        color: '#FEF08A',
        emissive: '#FACC15',
        emissiveIntensity: 0.9,
      })
    );
    trim.position.set(0, 1.08, 0);

    group.add(postL, postR, barTop, trim);
    return { group, halfZ: 0.44, extraSpeed: 0 };
  }

  if (kind === 'overhead') {
    const neonRedMat = new THREE.MeshStandardMaterial({
      color: '#F43F5E',
      emissive: '#E11D48',
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    const pillarGeo = new THREE.BoxGeometry(0.2, 2.9, 0.22);
    const pL = new THREE.Mesh(pillarGeo, steelMat);
    pL.position.set(-1.12, 1.45, 0);
    const pR = pL.clone();
    pR.position.x = 1.12;

    const signPanel = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.05, 0.26), steelMat);
    signPanel.position.set(0, 1.85, 0);
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.22, 0.3), neonRedMat);
    glowStrip.position.set(0, 1.38, 0);
    group.add(pL, pR, signPanel, glowStrip);
    return { group, halfZ: 0.45, extraSpeed: 0 };
  }

  if (kind === 'car') {
    // Moving city traffic car driving toward the player!
    const palette = ['#EF4444', '#38BDF8', '#F59E0B', '#00E676', '#A855F7'];
    const bodyColor = palette[Math.floor(Math.random() * palette.length)];
    const carMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.28,
      metalness: 0.62,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0B172A',
      emissive: '#1D4ED8',
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.9,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.85 });
    const headLightMat = new THREE.MeshStandardMaterial({
      color: '#FEF9C3',
      emissive: '#FDE047',
      emissiveIntensity: 2.0,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.72, 4.2), carMat);
    chassis.position.y = 0.68;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.62, 2.2), carMat);
    cabin.position.set(0, 1.32, -0.2);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.48, 0.08), glassMat);
    windshield.position.set(0, 1.3, 0.92);

    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.08), headLightMat);
    hlL.position.set(-0.62, 0.72, 2.11);
    const hlR = hlL.clone();
    hlR.position.x = 0.62;

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    [
      [-0.96, 0.32, 1.3],
      [0.96, 0.32, 1.3],
      [-0.96, 0.32, -1.3],
      [0.96, 0.32, -1.3],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, wy, wz);
      group.add(w);
    });

    group.add(chassis, cabin, windshield, hlL, hlR);
    return { group, halfZ: 2.15, extraSpeed: 5.5 };
  }

  // City Bus
  const busMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.38,
    metalness: 0.58,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    emissive: '#38BDF8',
    emissiveIntensity: 0.85,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.12, 2.55, 8.2), busMat);
  body.position.y = 1.62;
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 8.0), stripeMat);
  sideL.position.set(-1.07, 1.3, 0);
  const sideR = sideL.clone();
  sideR.position.x = 1.07;
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.95, 0.08),
    new THREE.MeshStandardMaterial({ color: '#0B172A', roughness: 0.1, metalness: 0.9 })
  );
  glass.position.set(0, 2.12, 4.11);
  const hlMat = new THREE.MeshStandardMaterial({
    color: '#FEF9C3',
    emissive: '#FDE047',
    emissiveIntensity: 1.8,
  });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), hlMat);
  hlL.position.set(-0.62, 0.98, 4.11);
  const hlR = hlL.clone();
  hlR.position.x = 0.62;
  group.add(body, sideL, sideR, glass, hlL, hlR);
  return { group, halfZ: 4.15, extraSpeed: 2.2 };
}

function buildCoin(tier: CoinTier): THREE.Group {
  const group = new THREE.Group();
  const color = tier === 100 ? '#38BDF8' : tier === 50 ? '#00E676' : '#FACC15';
  const emissive = tier === 100 ? '#0284C7' : tier === 50 ? '#059669' : '#B45309';

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(tier >= 50 ? 0.46 : 0.36, tier >= 50 ? 0.46 : 0.36, 0.12, 18),
    new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 0.55,
      metalness: 0.9,
      roughness: 0.16,
    })
  );
  disc.rotation.x = Math.PI / 2;
  group.add(disc);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(tier >= 50 ? 0.54 : 0.35, 0.045, 8, 20),
    new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      emissive: color,
      emissiveIntensity: 0.65,
      metalness: 0.95,
      roughness: 0.12,
    })
  );
  group.add(rim);
  return group;
}

export function RunnerGame({
  sfxMuted,
  voiceMuted,
  onExitToCalc,
  onSessionPointsChange,
}: RunnerGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<GamePhase>('ready');
  const [score, setScore] = useState<number>(() => loadGameScore());
  const [runPoints, setRunPoints] = useState<number>(0);
  const [distance, setDistance] = useState(0);
  const [bestDistance, setBestDistance] = useState<number>(() => loadBestDistance());
  const [popups, setPopups] = useState<ScorePopup[]>([]);
  const [scoreBump, setScoreBump] = useState(0);
  const [arrowUsedThisRun, setArrowUsedThisRun] = useState(false);
  const [burstId, setBurstId] = useState<number | null>(null);

  const sfxMutedRef = useRef(sfxMuted);
  sfxMutedRef.current = sfxMuted;
  const voiceMutedRef = useRef(voiceMuted);
  voiceMutedRef.current = voiceMuted;
  const bestDistanceRef = useRef(bestDistance);
  bestDistanceRef.current = bestDistance;
  const scoreRef = useRef(score);
  scoreRef.current = score;
  const runPointsRef = useRef(0);
  const onSessionPointsChangeRef = useRef(onSessionPointsChange);
  onSessionPointsChangeRef.current = onSessionPointsChange;
  const phaseRef = useRef<GamePhase>('ready');
  phaseRef.current = phase;
  const arrowUsedRef = useRef(false);

  const actionsRef = useRef<{
    moveLane: (dir: -1 | 1) => void;
    jump: () => void;
    slide: () => void;
    start: () => void;
  }>({
    moveLane: () => {},
    jump: () => {},
    slide: () => {},
    start: () => {},
  });

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const popupIdRef = useRef(0);

  const spawnPopup = useCallback((amount: number, gold = false) => {
    const id = ++popupIdRef.current;
    const xPct = gold ? 50 : 42 + ((id * 17) % 18);
    const yPct = gold ? 28 : 42;
    setPopups((prev) => [...prev.slice(-4), { id, amount, xPct, yPct, gold }]);
    setScoreBump(id);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 820);
  }, []);

  const addScore = useCallback(
    (delta: number, gold = false, speak = true) => {
      const next = scoreRef.current + delta;
      scoreRef.current = next;
      setScore(next);
      saveGameScore(next);

      const nextRun = runPointsRef.current + delta;
      runPointsRef.current = nextRun;
      setRunPoints(nextRun);
      onSessionPointsChangeRef.current?.(nextRun);

      spawnPopup(delta, gold);
      if (speak) {
        announceGamePointReceived(delta, voiceMutedRef.current, delta >= 50 || gold);
      }
    },
    [spawnPopup]
  );

  // Special arrow button near the top of the game screen: adds EXACTLY 200 points!
  const handleBonusArrowPress = useCallback(() => {
    if (arrowUsedRef.current) return;
    unlockAudio();
    arrowUsedRef.current = true;
    setArrowUsedThisRun(true);

    addScore(200, true, false);
    playSecretRewardSfx(sfxMutedRef.current, voiceMutedRef.current);

    const id = Date.now();
    setBurstId(id);
    window.setTimeout(() => {
      setBurstId((cur) => (cur === id ? null : cur));
    }, 1250);
  }, [addScore]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const isSoftwareGl = detectSoftwareGl();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070C1A');
    scene.fog = new THREE.Fog('#070C1A', 26, 98);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 140);
    camera.position.set(0, 4.9, 8.8);
    camera.lookAt(0, 1.4, -14);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Lighting
    const hemi = new THREE.HemisphereLight('#60A5FA', '#0D1322', 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#FFF5DC', 2.0);
    keyLight.position.set(9, 18, 12);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#00E676', 0.9);
    rimLight.position.set(-10, 8, -16);
    scene.add(rimLight);

    // Road Deck
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roadTex = createRoadTexture(maxAniso);
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_WIDTH, 160),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.7, metalness: 0.2 })
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.z = -56;
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Elevated left & right sidewalks for shops and pedestrians
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: '#1F293B', roughness: 0.85 });
    const swGeo = new THREE.BoxGeometry(5.6, 0.24, 160);
    const swL = new THREE.Mesh(swGeo, sidewalkMat);
    swL.position.set(-ROAD_WIDTH / 2 - 2.8, 0.12, -56);
    const swR = swL.clone();
    swR.position.x = ROAD_WIDTH / 2 + 2.8;
    scene.add(swL, swR);

    // Outer dark city ground
    const groundMat = new THREE.MeshStandardMaterial({ color: '#060912', roughness: 0.92 });
    const groundL = new THREE.Mesh(new THREE.PlaneGeometry(60, 160), groundMat);
    groundL.rotation.x = -Math.PI / 2;
    groundL.position.set(-40, -0.04, -56);
    const groundR = groundL.clone();
    groundR.position.x = 40;
    scene.add(groundL, groundR);

    // Shops flanking sidewalks
    const shopPairs: Array<{ group: THREE.Group }> = [];
    const shopThemes = [
      ['#38BDF8', '#0284C7'],
      ['#00E676', '#059669'],
      ['#F59E0B', '#D97706'],
      ['#EC4899', '#BE185D'],
      ['#A855F7', '#7E22CE'],
    ];
    for (let i = 0; i < 12; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const [signCol, awnCol] = shopThemes[i % shopThemes.length];
      const shop = buildShopFacade(side, signCol, awnCol);
      shop.position.set(side * 9.1, 0.24, 8 - Math.floor(i / 2) * 14);
      scene.add(shop);
      shopPairs.push({ group: shop });
    }

    // Tall city buildings behind shops (InstancedMesh)
    const winTex = createWindowTexture(maxAniso);
    const towerCount = 40;
    const towerGeo = new THREE.BoxGeometry(1, 1, 1);
    const towerMat = new THREE.MeshStandardMaterial({
      color: '#131C30',
      map: winTex,
      emissive: '#38BDF8',
      emissiveMap: winTex,
      emissiveIntensity: 0.42,
      roughness: 0.72,
    });
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
    towers.frustumCulled = false;
    const towerData: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
    for (let i = 0; i < towerCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 3.8 + (i % 3) * 1.5;
      const h = 10 + ((i * 7) % 18);
      const d = 4.8 + (i % 2) * 2.0;
      const x = side * (13.4 + w * 0.5 + (i % 3) * 2.4);
      const z = 10 - Math.floor(i / 2) * 6.0;
      towerData.push({ x, z, w, h, d });
      _tmpColor.setHex(i % 3 === 0 ? 0x1e3554 : i % 3 === 1 ? 0x14333a : 0x1e2540);
      towers.setColorAt(i, _tmpColor);
    }
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    scene.add(towers);

    // Street lamps on sidewalk edges (NO low crossbar across the camera sightline!)
    const lamps: THREE.Group[] = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.75, roughness: 0.35 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#FEF9C3',
      emissive: '#FDE047',
      emissiveIntensity: 1.5,
    });
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), poleMat);
      pole.position.y = 2.6;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), poleMat);
      arm.position.set(side === -1 ? 0.42 : -0.42, 5.15, 0);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.22), bulbMat);
      bulb.position.set(side === -1 ? 0.8 : -0.8, 5.05, 0);
      g.add(pole, arm, bulb);
      g.position.set(side * 5.2, 0.24, 6 - Math.floor(i / 2) * 16);
      scene.add(g);
      lamps.push(g);
    }

    // Pedestrians & little crowd along the left & right sidewalks!
    const pedestrians: PedestrianEntity[] = [];
    const shirtPalette = ['#38BDF8', '#00E676', '#F43F5E', '#FACC15', '#A855F7', '#F97316'];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = buildPedestrian(shirtPalette[i % shirtPalette.length]);
      const baseX = side * (6.1 + (i % 3) * 0.45);
      const z = 4 - i * 5.8;
      g.position.set(baseX, 0.24, z);
      g.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(g);
      pedestrians.push({
        group: g,
        baseX,
        phase: Math.random() * Math.PI * 2,
        walkSpeed: 0.6 + (i % 3) * 0.4,
        bobAmp: 0.04 + (i % 2) * 0.03,
      });
    }

    // Player
    const runner = buildRunnerRig();
    scene.add(runner.root);

    // Dynamic pools
    const obstacles: ObstacleEntity[] = [];
    const coins: CoinEntity[] = [];
    const particles: Particle[] = [];
    const partGeo = new THREE.OctahedronGeometry(0.14, 0);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: '#FACC15' }));
      m.visible = false;
      scene.add(m);
      particles.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.42, active: false });
    }

    const spawnBurst = (pos: THREE.Vector3, colorHex: string, count: number) => {
      let spawned = 0;
      for (const p of particles) {
        if (p.active) continue;
        p.active = true;
        p.life = 0;
        p.mesh.visible = true;
        p.mesh.position.copy(pos);
        (p.mesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
        const angle = Math.random() * Math.PI * 2;
        const spd = 2.4 + Math.random() * 4.0;
        p.vel.set(Math.cos(angle) * spd, 2.2 + Math.random() * 3.8, Math.sin(angle) * spd * 0.6);
        spawned++;
        if (spawned >= count) break;
      }
    };

    const addObstacle = (kind: ObstacleKind, lane: number, z: number) => {
      const { group, halfZ, extraSpeed } = buildObstacle(kind);
      group.position.set(LANE_XS[lane], 0, z);
      scene.add(group);
      obstacles.push({ kind, lane, mesh: group, halfZ, extraSpeed });
    };

    const addCoin = (tier: CoinTier, lane: number, y: number, z: number) => {
      const group = buildCoin(tier);
      group.position.set(LANE_XS[lane], y, z);
      scene.add(group);
      coins.push({ tier, lane, baseY: y, mesh: group, phase: Math.random() * Math.PI * 2 });
    };

    let lane = 1;
    let playerX = 0;
    let playerY = 0;
    let playerVy = 0;
    let slideTimer = 0;
    let speed = BASE_SPEED;
    let runTime = 0;
    let dist = 0;
    let spawnDist = 22;
    let waveIndex = 0;
    let lastHudSync = 0;
    let shakeTimer = 0;

    const clearDynamicEntities = () => {
      obstacles.forEach((o) => scene.remove(o.mesh));
      obstacles.length = 0;
      coins.forEach((c) => scene.remove(c.mesh));
      coins.length = 0;
      particles.forEach((p) => {
        p.active = false;
        p.mesh.visible = false;
      });
    };

    const spawnPreviewLine = () => {
      for (let i = 0; i < 4; i++) addCoin(10, 1, 1.05, -10 - i * 2.5);
      addCoin(50, 0, 1.12, -20);
      addCoin(100, 2, 1.2, -26);
      addObstacle('car', 0, -34);
      addObstacle('barrier', 2, -44);
    };

    const spawnWave = (zStart: number) => {
      waveIndex++;
      const safeLane = Math.floor(Math.random() * 3);
      const otherLanes = [0, 1, 2].filter((l) => l !== safeLane);
      const count = waveIndex % 3 === 0 ? 2 : 1;

      for (let i = 0; i < count; i++) {
        const l = otherLanes[i];
        const r = Math.random();
        const kind: ObstacleKind =
          r < 0.34 ? 'car' : r < 0.6 ? 'barrier' : r < 0.82 ? 'overhead' : 'bus';
        addObstacle(kind, l, zStart);
        if (kind === 'barrier') addCoin(50, l, 2.35, zStart);
        if (kind === 'overhead') addCoin(50, l, 0.72, zStart);
      }

      for (let i = 0; i < 3; i++) {
        addCoin(10, safeLane, 1.05, zStart + 4 - i * 2.6);
      }
      if (waveIndex % 2 === 0) {
        addCoin(100, safeLane, 1.2, zStart - 6);
      }
    };

    const resetAndStart = () => {
      unlockAudio();
      clearDynamicEntities();
      lane = 1;
      playerX = 0;
      playerY = 0;
      playerVy = 0;
      slideTimer = 0;
      speed = BASE_SPEED;
      runTime = 0;
      dist = 0;
      spawnDist = 20;
      waveIndex = 0;
      shakeTimer = 0;
      arrowUsedRef.current = false;
      setArrowUsedThisRun(false);
      runPointsRef.current = 0;
      setRunPoints(0);
      onSessionPointsChangeRef.current?.(0);
      setDistance(0);
      setPopups([]);
      spawnPreviewLine();
      setPhase('playing');
      phaseRef.current = 'playing';
    };

    actionsRef.current = {
      moveLane: (dir: -1 | 1) => {
        if (phaseRef.current !== 'playing') return;
        const next = Math.max(0, Math.min(2, lane + dir));
        if (next !== lane) lane = next;
      },
      jump: () => {
        if (phaseRef.current !== 'playing') return;
        if (playerY <= 0.08) {
          slideTimer = 0;
          playerVy = JUMP_VEL;
          playJumpSfx(sfxMutedRef.current);
        }
      },
      slide: () => {
        if (phaseRef.current !== 'playing') return;
        if (playerY > 0.25) playerVy = -26;
        slideTimer = SLIDE_DURATION;
        playSlideSfx(sfxMutedRef.current);
      },
      start: resetAndStart,
    };

    spawnPreviewLine();
    if (!isSoftwareGl) renderer.compile(scene, camera);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const isPlaying = phaseRef.current === 'playing';
      const moveSpeed = isPlaying ? speed : phaseRef.current === 'ready' ? 6.2 : 0;

      runTime += dt;
      roadTex.offset.y -= moveSpeed * dt * 0.062;

      for (const s of shopPairs) {
        s.group.position.z += moveSpeed * dt;
        if (s.group.position.z > 14) s.group.position.z -= 84;
      }

      for (let i = 0; i < towerCount; i++) {
        const t = towerData[i];
        t.z += moveSpeed * dt;
        if (t.z > 16) t.z -= (towerCount / 2) * 6.0;
        _tmpVec.set(t.x, t.h * 0.5 - 0.1, t.z);
        _tmpScale.set(t.w, t.h, t.d);
        _tmpMat.compose(_tmpVec, _tmpQuat, _tmpScale);
        towers.setMatrixAt(i, _tmpMat);
      }
      towers.instanceMatrix.needsUpdate = true;

      for (const lamp of lamps) {
        lamp.position.z += moveSpeed * dt;
        if (lamp.position.z > 10) lamp.position.z -= 96;
      }

      for (const ped of pedestrians) {
        ped.group.position.z += (moveSpeed + ped.walkSpeed) * dt;
        ped.group.position.y = 0.24 + Math.abs(Math.sin(runTime * 4 + ped.phase)) * ped.bobAmp;
        if (ped.group.position.z > 10) ped.group.position.z -= 92;
      }

      const targetX = LANE_XS[lane];
      const prevX = playerX;
      playerX = THREE.MathUtils.damp(playerX, targetX, 15, dt);
      const vx = dt > 0 ? (playerX - prevX) / dt : 0;

      if (playerY > 0 || playerVy > 0) {
        playerY += playerVy * dt;
        playerVy -= GRAVITY * dt;
        if (playerY <= 0) {
          playerY = 0;
          playerVy = 0;
        }
      }
      if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);
      const isSliding = slideTimer > 0 && playerY < 0.15;

      runner.root.position.set(playerX, 0, 0);
      runner.body.position.y =
        playerY +
        (isSliding
          ? -0.45
          : Math.abs(Math.sin(runTime * (isPlaying ? 12 : 6))) * (playerY > 0 ? 0 : 0.08));
      runner.body.rotation.z = THREE.MathUtils.clamp(-vx * 0.032, -0.28, 0.28);
      runner.body.rotation.x = THREE.MathUtils.damp(
        runner.body.rotation.x,
        isSliding ? -0.82 : playerY > 0.1 ? 0.18 : 0.1,
        14,
        dt
      );
      runner.body.scale.set(isSliding ? 1.06 : 1, isSliding ? 0.62 : 1, isSliding ? 1.06 : 1);

      if (isPlaying || phaseRef.current === 'ready') {
        const stride = Math.sin(runTime * (isPlaying ? 13 : 6));
        const inAir = playerY > 0.12;
        runner.legL.rotation.x = inAir ? 0.55 : isSliding ? -0.5 : stride * 0.9;
        runner.legR.rotation.x = inAir ? -0.35 : isSliding ? 0.45 : -stride * 0.9;
        runner.armL.rotation.x = inAir ? -0.65 : isSliding ? 0.7 : -stride * 0.8;
        runner.armR.rotation.x = inAir ? -0.65 : isSliding ? 0.7 : stride * 0.8;
      }

      const shadowScale = THREE.MathUtils.clamp(1 - playerY * 0.16, 0.42, 1);
      runner.shadow.scale.setScalar(shadowScale);
      (runner.shadow.material as THREE.MeshBasicMaterial).opacity = 0.55 * shadowScale;

      if (isPlaying) {
        dist += speed * dt;
        speed = Math.min(MAX_SPEED, BASE_SPEED + dist * 0.012);
        spawnDist -= speed * dt;
        if (spawnDist <= 0) {
          spawnWave(-82);
          spawnDist = THREE.MathUtils.clamp(22 - dist * 0.003, 15, 22);
        }

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.mesh.position.z += (speed + obs.extraSpeed) * dt;

          const dz = Math.abs(obs.mesh.position.z);
          const dx = Math.abs(obs.mesh.position.x - playerX);
          if (dx < 0.96 && dz < obs.halfZ + 0.3) {
            let hit = false;
            if (obs.kind === 'bus') hit = playerY < 2.75;
            else if (obs.kind === 'car') hit = playerY < 1.5;
            else if (obs.kind === 'barrier') hit = playerY < 0.95;
            else if (obs.kind === 'overhead') hit = !isSliding;

            if (hit) {
              playCrashSfx(sfxMutedRef.current);
              shakeTimer = 0.32;
              spawnBurst(runner.root.position.clone().setY(1.2), '#EF4444', 18);
              const finalDist = Math.floor(dist);
              setDistance(finalDist);
              if (finalDist > bestDistanceRef.current) {
                bestDistanceRef.current = finalDist;
                setBestDistance(finalDist);
                saveBestDistance(finalDist);
              }
              setPhase('gameover');
              phaseRef.current = 'gameover';
              break;
            }
          }

          if (obs.mesh.position.z > 14) {
            scene.remove(obs.mesh);
            obstacles.splice(i, 1);
          }
        }

        for (let i = coins.length - 1; i >= 0; i--) {
          const c = coins[i];
          c.mesh.position.z += speed * dt;
          c.mesh.rotation.y += dt * 3.5;
          c.mesh.position.y = c.baseY + Math.sin(runTime * 4.5 + c.phase) * 0.14;

          const dz = Math.abs(c.mesh.position.z);
          const dx = Math.abs(c.mesh.position.x - playerX);
          const playerCenterY = playerY + (isSliding ? 0.52 : 1.05);
          const dy = Math.abs(c.mesh.position.y - playerCenterY);
          if (dx < 1.15 && dz < 1.2 && dy < 1.35) {
            const burstColor =
              c.tier === 100 ? '#38BDF8' : c.tier === 50 ? '#00E676' : '#FACC15';
            spawnBurst(c.mesh.position, burstColor, c.tier >= 50 ? 12 : 6);
            playCoinSfx(sfxMutedRef.current, c.tier);
            addScore(c.tier, false);
            scene.remove(c.mesh);
            coins.splice(i, 1);
            continue;
          }

          if (c.mesh.position.z > 12) {
            scene.remove(c.mesh);
            coins.splice(i, 1);
          }
        }

        if (runTime - lastHudSync > 0.12) {
          lastHudSync = runTime;
          setDistance(Math.floor(dist));
        }
      } else {
        for (const c of coins) {
          c.mesh.rotation.y += dt * 2.8;
          c.mesh.position.y = c.baseY + Math.sin(runTime * 3.5 + c.phase) * 0.12;
        }
      }

      for (const p of particles) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.y -= 14 * dt;
        p.mesh.scale.setScalar(1 - p.life / p.maxLife);
      }

      let camShakeX = 0;
      let camShakeY = 0;
      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt);
        camShakeX = (Math.random() - 0.5) * 0.42 * shakeTimer * 3;
        camShakeY = (Math.random() - 0.5) * 0.42 * shakeTimer * 3;
      }
      camera.position.x = THREE.MathUtils.damp(camera.position.x, playerX * 0.45, 6, dt) + camShakeX;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.9 + playerY * 0.35, 5, dt) + camShakeY;
      camera.lookAt(playerX * 0.25, 1.4, -14);

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        actionsRef.current.moveLane(-1);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        actionsRef.current.moveLane(1);
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w' || e.key === ' ') {
        e.preventDefault();
        if (phaseRef.current !== 'playing') actionsRef.current.start();
        else actionsRef.current.jump();
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        actionsRef.current.slide();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKey);
      clearDynamicEntities();
      roadTex.dispose();
      winTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [addScore]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) actionsRef.current.moveLane(dx > 0 ? 1 : -1);
    else if (dy < 0) actionsRef.current.jump();
    else actionsRef.current.slide();
  };

  return (
    <div
      className="relative flex flex-1 min-h-0 flex-col overflow-hidden bg-[#070C1A] select-none"
      style={{ touchAction: 'none' }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Clean Single Top Game HUD (Back, Score, Special +200 Arrow, Distance) */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3 pt-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Back to calculator"
            onClick={() => onExitToCalc(runPointsRef.current)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 text-[#E2E8F0] active:scale-95"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.86)' }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            key={scoreBump}
            className={[
              'flex items-center gap-1.5 rounded-xl border border-[#FACC15]/45 px-2.5 py-1.5 font-mono text-sm font-bold text-[#FACC15] tabular-nums',
              scoreBump > 0 ? 'animate-coin-bump' : '',
            ].join(' ')}
            style={{ backgroundColor: 'rgba(16, 12, 5, 0.86)' }}
          >
            <Coins className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{runPoints.toLocaleString()}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Special Arrow Button inside the game — adds EXACTLY 200 points */}
          <button
            type="button"
            onClick={handleBonusArrowPress}
            disabled={arrowUsedThisRun}
            aria-label="Arrow"
            className={[
              'flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-90',
              arrowUsedThisRun
                ? 'border-white/10 text-[#64748B] opacity-40 cursor-default'
                : 'border-[#FACC15]/60 text-[#FACC15] shadow-[0_0_14px_rgba(250,204,21,0.3)] hover:bg-[#FACC15]/15',
            ].join(' ')}
            style={{ backgroundColor: 'rgba(20, 15, 4, 0.88)' }}
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            className="flex items-center gap-2 rounded-xl border border-white/10 px-2.5 py-1.5 font-mono text-xs font-semibold text-[#E2E8F0] tabular-nums"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.86)' }}
          >
            <span>{distance}m</span>
            <span className="flex items-center gap-0.5 text-[#00E676]">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              {bestDistance}m
            </span>
          </div>
        </div>
      </div>

      {/* Floating Score Popups */}
      {popups.map((p) => (
        <div
          key={p.id}
          aria-hidden="true"
          className={[
            'animate-coin-pop pointer-events-none absolute z-20 font-display font-extrabold drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] tabular-nums',
            p.gold
              ? 'text-3xl text-[#FACC15]'
              : p.amount >= 100
                ? 'text-2xl text-[#38BDF8]'
                : p.amount >= 50
                  ? 'text-xl text-[#00E676]'
                  : 'text-lg text-[#FEF08A]',
          ].join(' ')}
          style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
        >
          +{p.amount}
        </div>
      ))}

      {burstId !== null && <SecretBurstOverlay burstId={burstId} amount={200} />}

      {/* Start Overlay */}
      {phase === 'ready' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-end pb-20 px-5 pointer-events-none">
          <div
            className="pointer-events-auto flex w-full max-w-[270px] flex-col items-center gap-3 rounded-2xl border border-[#38BDF8]/35 px-5 py-4 text-center shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
            style={{ backgroundColor: 'rgba(6, 11, 24, 0.88)' }}
          >
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#F8FAFC]">
              City <span className="text-[#00E676]">Runner</span>
            </h2>
            <button
              type="button"
              onClick={() => actionsRef.current.start()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00E676] to-[#38BDF8] py-3 font-display text-base font-extrabold text-[#041016] transition-transform active:scale-95"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              Play
            </button>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {phase === 'gameover' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center px-5">
          <div
            className="flex w-full max-w-[290px] flex-col items-center gap-3 rounded-2xl border border-[#EF4444]/45 px-5 py-5 text-center shadow-[0_20px_50px_rgba(0,0,0,0.75)]"
            style={{ backgroundColor: 'rgba(6, 11, 24, 0.94)' }}
          >
            <div className="font-display text-2xl font-extrabold text-[#F8FAFC]">Run Over</div>
            <div className="grid w-full grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-[#0D1526] p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                  Score
                </div>
                <div className="font-display text-xl font-extrabold text-[#FACC15] tabular-nums">
                  {score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0D1526] p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                  Distance
                </div>
                <div className="font-display text-xl font-extrabold text-[#38BDF8] tabular-nums">
                  {distance}m
                </div>
              </div>
            </div>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => onExitToCalc(runPointsRef.current)}
                className="flex-1 rounded-xl border border-white/15 bg-[#10192A] py-2.5 font-display text-sm font-bold text-[#CBD5E1] active:scale-95"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => actionsRef.current.start()}
                className="flex flex-[1.5] items-center justify-center gap-1.5 rounded-xl bg-[#00E676] py-2.5 font-display text-sm font-extrabold text-[#04140D] active:scale-95"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Thumb Controls */}
      <div className="relative z-10 mt-auto grid grid-cols-4 gap-2 px-3 pb-3 pt-2">
        <button
          type="button"
          aria-label="Move left"
          onPointerDown={(e) => {
            e.preventDefault();
            actionsRef.current.moveLane(-1);
          }}
          className="flex h-12 items-center justify-center rounded-xl border border-[#38BDF8]/30 text-[#38BDF8] active:scale-95 active:bg-[#38BDF8]/20"
          style={{ backgroundColor: 'rgba(10, 18, 34, 0.84)' }}
        >
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Slide"
          onPointerDown={(e) => {
            e.preventDefault();
            actionsRef.current.slide();
          }}
          className="flex h-12 items-center justify-center rounded-xl border border-[#F43F5E]/35 text-[#FB7185] active:scale-95 active:bg-[#F43F5E]/20"
          style={{ backgroundColor: 'rgba(10, 18, 34, 0.84)' }}
        >
          <ChevronDown className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            actionsRef.current.jump();
          }}
          className="flex h-12 items-center justify-center rounded-xl border border-[#00E676]/40 text-[#00E676] active:scale-95 active:bg-[#00E676]/20"
          style={{ backgroundColor: 'rgba(10, 18, 34, 0.84)' }}
        >
          <ChevronUp className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Move right"
          onPointerDown={(e) => {
            e.preventDefault();
            actionsRef.current.moveLane(1);
          }}
          className="flex h-12 items-center justify-center rounded-xl border border-[#38BDF8]/30 text-[#38BDF8] active:scale-95 active:bg-[#38BDF8]/20"
          style={{ backgroundColor: 'rgba(10, 18, 34, 0.84)' }}
        >
          <ChevronRight className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
