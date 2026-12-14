import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import {
  AdditiveBlending, CanvasTexture, Color, MathUtils, PMREMGenerator, Sprite, SpriteMaterial, Vector3,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import useAudioLipSync from "@/hooks/useAudioLipSync";
import { voiceAnalyserRef } from "@/voiceEqualizer";

const PUBLIC_URL = process.env.PUBLIC_URL || "";
const MODEL_URL = `${PUBLIC_URL}/avatars/sirius-mature-parle.glb`;
const POSTER_URL = `${PUBLIC_URL}/avatars/sirius-mature.png`;
const DRACO_PATH = `${PUBLIC_URL}/vendor/three/draco/`;
const BASIS_PATH = `${PUBLIC_URL}/vendor/three/basis/`;
const STATES = new Set(["idle", "listening", "thinking", "speaking"]);
const PAINT_INTERVAL = 1 / 30;

// Cadre commun au modèle et à l'image de secours, exprimé en fractions de la hauteur d'origine.
const MODEL_HEIGHT = 2.77;
const POSTER_ASPECT = 3 / 2;
const HEAD_FRAME = { width: 0.53, height: 0.64, centerY: 0.31 };
const POSTER_FRAME_STYLE = {
  width: `min(${100 * POSTER_ASPECT / HEAD_FRAME.width}cqw, ${100 * POSTER_ASPECT / HEAD_FRAME.height}cqh)`,
  transform: `translate(-50%, -${100 * HEAD_FRAME.centerY}%)`,
};

// Canaux pilotés → noms de morphs acceptés, du standard ARKit aux noms du portrait ΣIRIUS actuel.
// Le portrait actuel ouvre la bouche et ferme les paupières par la texture peinte, pas par ses morphs.
const MORPH_CHANNELS = {
  jawOpen: ["jawOpen"],
  mouthFunnel: ["mouthFunnel"],
  mouthPucker: ["mouthPucker"],
  mouthSmileLeft: ["mouthSmileLeft", "sourire"],
  mouthSmileRight: ["mouthSmileRight", "sourire"],
  eyeBlinkLeft: ["eyeBlinkLeft"],
  eyeBlinkRight: ["eyeBlinkRight"],
  browInnerUp: ["browInnerUp", "reflexion"],
  headTilt: ["inclinaison"],
  throat: ["glotte"],
  neckTension: ["muscles_cou"],
};
// Voyants des tempes peints dans la texture (UV glTF), utilisés quand le modèle n'a aucun matériau émissif.
const TEMPLE_LIGHT_UVS = [[0.4033, 0.1785], [0.5786, 0.1784]];
const GLOW_COLORS = { idle: new Color("#ffaa33"), listening: new Color("#ffc861"), thinking: new Color("#ff9a1f"), speaking: new Color("#ffb347") };
const JAW_MAX_ANGLE = 0.22;

let dracoLoader;
let ktx2Loader;
function configureLoader(loader, gl) {
  dracoLoader ||= new DRACOLoader().setDecoderPath(DRACO_PATH);
  ktx2Loader ||= new KTX2Loader().setTranscoderPath(BASIS_PATH).detectSupport(gl);
  loader.setDRACOLoader(dracoLoader);
  loader.setKTX2Loader(ktx2Loader);
}

function smoothstep(value, min, max) {
  return MathUtils.smoothstep(value, min, max);
}

function ease(current, target, dt, speed) {
  return current + (target - current) * (1 - Math.exp(-dt * speed));
}

function wantsDiagnostic() {
  if (process.env.NODE_ENV === "development") return true;
  try { return localStorage.getItem("sirius_avatar_debug") === "1"; } catch { return false; }
}

// Parcourt la hiérarchie : os, morphs, mâchoire rigide et matériaux émissifs.
export function inspectRig(root) {
  const bones = [];
  const morphMeshes = [];
  const emissive = new Set();
  let jawMesh = null;
  root.traverse((object) => {
    if (object.isBone) bones.push(object);
    if (!object.isMesh) return;
    if (object.morphTargetDictionary && Object.keys(object.morphTargetDictionary).length) {
      // Liste complète du fichier, mémorisée avant que resolveChannels n'élague les morphs inutilisés.
      object.userData.siriusSourceMorphs ||= Object.keys(object.morphTargetDictionary);
      morphMeshes.push(object);
    }
    if (/jaw|chin|mentonni/i.test(object.name) && !object.morphTargetDictionary) jawMesh ||= object;
    [object.material].flat().forEach((material) => {
      if (material?.emissive && (material.emissiveMap || material.emissiveIntensity > 0)
        && material.emissive.getHex() !== 0) emissive.add(material);
    });
  });
  const score = (mesh) => Object.values(MORPH_CHANNELS).flat()
    .filter((name) => name in mesh.morphTargetDictionary).length;
  const face = morphMeshes.slice().sort((a, b) => score(b) - score(a))[0] || null;
  const bone = (pattern) => bones.find((item) => pattern.test(item.name)) || null;
  return {
    bones,
    morphMeshes,
    face,
    jawBone: bone(/jaw/i),
    jawMesh,
    spine: bones.filter((item) => /spine/i.test(item.name)).pop() || null,
    neck: bone(/neck/i),
    head: bone(/^(mixamorig:?)?head$/i) || bone(/head(?!.*(end|top))/i),
    emissive: [...emissive],
  };
}

function logRigDiagnostic(rig, channels) {
  /* eslint-disable no-console */
  console.groupCollapsed("[ΣIRIUS] Diagnostic du modèle 3D");
  console.log("Os détectés :", rig.bones.length ? rig.bones.map((item) => item.name) : "aucun");
  rig.morphMeshes.forEach((mesh) => console.log(`Morph targets de « ${mesh.name || "(sans nom)"} » :`,
    mesh.userData.siriusSourceMorphs.join(", ")));
  console.log("Correspondance des canaux :", Object.entries(channels).map(([key, value]) => `${key} → ${value.name}`).join(", "));
  console.log("Mâchoire rigide :", rig.jawBone?.name || rig.jawMesh?.name || "aucune (mentonnière peinte dans la texture)");
  console.log("Os de vie (Spine / Neck / Head) :", [rig.spine, rig.neck, rig.head].map((item) => item?.name || "—"));
  console.log("Matériaux émissifs :", rig.emissive.length ? rig.emissive.map((item) => item.name || item.type) : "aucun (lueurs ajoutées)");
  console.groupEnd();
  /* eslint-enable no-console */
}

// Ne garde que les morphs pilotés : une texture de morphs plus petite pour les GPU mobiles.
function resolveChannels(mesh) {
  if (!mesh) return {};
  if (!mesh.userData.siriusChannels) {
    const dictionary = mesh.morphTargetDictionary;
    const used = [...new Set(Object.values(MORPH_CHANNELS)
      .map((names) => names.find((name) => name in dictionary)).filter(Boolean))];
    const attributes = mesh.geometry.morphAttributes;
    for (const [channel, targets] of Object.entries(attributes)) {
      attributes[channel] = used.map((name) => targets[dictionary[name]]);
    }
    mesh.updateMorphTargets();
    mesh.morphTargetDictionary = Object.fromEntries(used.map((name, index) => [name, index]));
    mesh.userData.siriusChannels = Object.fromEntries(Object.entries(MORPH_CHANNELS).flatMap(([channel, names]) => {
      const name = names.find((item) => item in mesh.morphTargetDictionary);
      return name ? [[channel, { name, index: mesh.morphTargetDictionary[name] }]] : [];
    }));
  }
  return mesh.userData.siriusChannels;
}

function applyGlassFinish(material, accent) {
  // Le modèle est déjà texturé : le relief porte les reflets sans passe de réfraction.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.siriusAccent = accent;
    shader.vertexShader = `varying vec3 siriusViewPosition;\n${shader.vertexShader}`.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nsiriusViewPosition = mvPosition.xyz;",
    );
    shader.fragmentShader = `uniform float siriusAccent;\nvarying vec3 siriusViewPosition;\n${shader.fragmentShader}`.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      #ifdef USE_MAP
        vec2 face = (vMapUv - vec2(0.492, 0.287)) / vec2(0.165, 0.291);
        float mask = 1.0 - smoothstep(0.72, 1.0, length(face));
        vec3 normal = normalize(cross(dFdx(siriusViewPosition), dFdy(siriusViewPosition)));
        float rim = smoothstep(0.28, 0.94, 1.0 - abs(normal.z));
        float temples = smoothstep(0.55, 0.94, abs(face.x)) * (1.0 - smoothstep(0.08, 0.56, abs(face.y)));
        diffuseColor.rgb *= 1.0 - mask * 0.06;
        diffuseColor.rgb += mask * rim * (vec3(0.10, 0.061, 0.027) + vec3(0.05, 0.03, 0.0) * (siriusAccent * temples));
        diffuseColor.a *= 1.0 - mask * rim * 0.10;
      #endif
      `,
    );
  };
  material.needsUpdate = true;
}

function decodeCrops(crops = []) {
  return Promise.all(crops.map(async (crop) => {
    const image = new Image();
    image.src = `data:image/png;base64,${crop.data}`;
    await image.decode();
    return { ...crop, image };
  }));
}

// Remplace le halo bleu de l'image d'origine par un noir chaud ; la peau, l'or et le blanc ont un rouge ≥ bleu.
function removeBlueHalo(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return image;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const weight = Math.min(1, Math.max(0, (data[i + 2] - r - 6) / 34));
    if (!weight) continue;
    data[i + 1] += (r * 0.9 - data[i + 1]) * weight;
    data[i + 2] += (r * 0.75 - data[i + 2]) * weight;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

// Paupières et bouches peintes du portrait actuel : la texture est redessinée à la demande.
async function createPaintedFace(mesh) {
  const { naturalLids = [], closedEyes = [], mouthFrames = [] } = mesh.userData;
  const originalTexture = mesh.material.map;
  const originalImage = originalTexture?.image;
  if (!originalImage || !naturalLids.length) return null;
  const [lids, mouths] = await Promise.all([decodeCrops(closedEyes), decodeCrops(mouthFrames)]);
  const canvas = document.createElement("canvas");
  canvas.width = originalImage.width;
  canvas.height = originalImage.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de préparer la texture du visage de ΣIRIUS.");
  const baseImage = removeBlueHalo(originalImage);
  const texture = new CanvasTexture(canvas);
  texture.flipY = originalTexture.flipY;
  texture.colorSpace = originalTexture.colorSpace;
  mesh.material.map = texture;
  mesh.material.needsUpdate = true;

  const paint = (blink, mouth) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(baseImage, 0, 0);
    if (mouth > 0 && mouths.length === 2) {
      const [half, open] = mouths;
      context.save();
      context.globalAlpha = Math.min(1, mouth / 0.45);
      context.drawImage(half.image, half.x, half.y);
      if (mouth > 0.45) {
        context.globalAlpha = smoothstep(mouth, 0.45, 0.95);
        context.drawImage(open.image, open.x, open.y);
      }
      context.restore();
    }
    if (blink > 0 && lids.length) {
      naturalLids.forEach((eye, index) => {
        const crop = lids[index];
        if (!crop) return;
        const edge = eye.map(([x, top, bottom]) => [x, top + blink * (bottom - top + 1.5)]);
        context.save();
        context.beginPath();
        context.rect(crop.x, crop.y, crop.image.width, crop.image.height);
        eye.forEach(([x, top], i) => (i === 0 ? context.moveTo(x, top) : context.lineTo(x, top)));
        [...eye].reverse().forEach(([x, , bottom]) => context.lineTo(x, bottom));
        context.closePath();
        context.clip("evenodd");
        context.globalAlpha = smoothstep(blink, 0, 0.55);
        context.drawImage(crop.image, crop.x, crop.y);
        context.restore();

        context.save();
        context.beginPath();
        eye.forEach(([x, top], i) => (i === 0 ? context.moveTo(x, top - 1) : context.lineTo(x, top - 1)));
        [...edge].reverse().forEach(([x, y]) => context.lineTo(x, y));
        context.closePath();
        context.clip();
        context.drawImage(crop.image, crop.x, crop.y);
        context.restore();
        if (blink < 0.97) {
          context.beginPath();
          edge.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
          context.strokeStyle = `rgba(28, 16, 12, ${0.55 * Math.sin(Math.PI * blink)})`;
          context.lineWidth = 1.6;
          context.lineCap = "round";
          context.stroke();
        }
      });
    }
    texture.needsUpdate = true;
  };
  paint(0, 0);
  return { paint, dispose: () => { mesh.material.map = originalTexture; texture.dispose(); } };
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.18, "rgba(255,230,180,0.85)");
  gradient.addColorStop(0.5, "rgba(255,170,60,0.25)");
  gradient.addColorStop(1, "rgba(255,150,40,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

// Sommet le plus proche de chaque voyant peint ; sa position suit ensuite les morphs actifs.
function templeAnchors(mesh) {
  const uv = mesh.geometry.attributes.uv;
  if (!uv) return [];
  return TEMPLE_LIGHT_UVS.map(([u, v]) => {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < uv.count; i += 1) {
      const distance = (uv.getX(i) - u) ** 2 + (uv.getY(i) - v) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = i; }
    }
    return best;
  });
}

const scratch = new Vector3();
function morphedPosition(mesh, index, target) {
  const position = mesh.geometry.attributes.position;
  target.fromBufferAttribute(position, index);
  const morphs = mesh.geometry.morphAttributes.position || [];
  mesh.morphTargetInfluences?.forEach((influence, morph) => {
    if (influence && morphs[morph]) target.add(scratch.fromBufferAttribute(morphs[morph], index).multiplyScalar(influence));
  });
  return target;
}

function PortraitCamera() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    const aspect = size.width / size.height;
    const halfHeight = MODEL_HEIGHT / 2 * Math.max(HEAD_FRAME.height, HEAD_FRAME.width / aspect);
    camera.manual = true;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.zoom = 1;
    camera.position.set(0, MODEL_HEIGHT * (0.5 - HEAD_FRAME.centerY), 6);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

// Reflets PBR légers, générés localement (aucune HDR téléchargée) et seulement pour un modèle PBR.
function LightEnvironment({ enabled }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    if (!enabled) return undefined;
    const generator = new PMREMGenerator(gl);
    const environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.35;
    generator.dispose();
    return () => { scene.environment = null; environment.dispose(); };
  }, [enabled, gl, scene]);
  return null;
}

function AvatarModel({ stateRef, analyserRef, onReady }) {
  const gl = useThree((state) => state.gl);
  const gltf = useLoader(GLTFLoader, MODEL_URL, (loader) => configureLoader(loader, gl));
  const rig = useMemo(() => inspectRig(gltf.scene), [gltf]);
  const channels = useMemo(() => resolveChannels(rig.face), [rig]);
  const lipSync = useAudioLipSync(analyserRef);
  const painted = useRef(null);
  const accent = useMemo(() => ({ value: 0 }), []);
  const reducedMotionQuery = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const pbr = useMemo(() => {
    let found = false;
    gltf.scene.traverse((object) => { if (object.isMesh && object.material?.isMeshStandardMaterial) found = true; });
    return found;
  }, [gltf]);
  const glows = useMemo(() => {
    if (rig.emissive.length || !rig.face) return [];
    const map = glowTexture();
    return templeAnchors(rig.face).map((vertex) => {
      const sprite = new Sprite(new SpriteMaterial({
        map, color: GLOW_COLORS.idle.clone(), blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
      }));
      sprite.renderOrder = 2;
      sprite.userData.vertex = vertex;
      return sprite;
    });
  }, [rig]);
  const rest = useMemo(() => {
    const save = (object) => object && { object, rotation: object.rotation.clone() };
    return {
      jaw: save(rig.jawBone || rig.jawMesh), spine: save(rig.spine), neck: save(rig.neck), head: save(rig.head),
      emissive: rig.emissive.map((material) => ({ material, intensity: material.emissiveIntensity || 1 })),
    };
  }, [rig]);
  const motion = useRef({
    t: 0, mouth: 0, glow: 0.3, tilt: 0, brow: 0, smile: 0.4, throat: 0, tension: 0, funnel: 0, pucker: 0,
    blinkStart: null, blinkDepth: 1, nextBlink: 2.4 + Math.random() * 3, paintedAt: -1, lastBlink: -1, lastMouth: -1,
  });

  useEffect(() => {
    let cancelled = false;
    const face = rig.face;
    if (face?.material && !rig.emissive.length && !pbr) applyGlassFinish(face.material, accent);
    glows.forEach((sprite) => face?.add(sprite));
    if (wantsDiagnostic()) logRigDiagnostic(rig, channels);
    (async () => {
      try {
        painted.current = face?.isMesh ? await createPaintedFace(face) : null;
        if (!cancelled) onReady();
      } catch (error) {
        if (!cancelled) onReady(error);
      }
    })();
    return () => {
      cancelled = true;
      painted.current?.dispose();
      painted.current = null;
      glows.forEach((sprite) => { sprite.removeFromParent(); sprite.material.map?.dispose(); sprite.material.dispose(); });
    };
  }, [rig, channels, glows, accent, pbr, onReady]);

  useFrame((_, delta) => {
    const m = motion.current;
    const dt = Math.min(delta, 0.1);
    m.t += dt;
    const t = m.t;
    const state = stateRef.current;
    const reducedMotion = reducedMotionQuery?.matches;
    const audio = lipSync.current;
    const speaking = state === "speaking";

    // Parole : le flux audio réel prime ; à défaut (voix système, écran déporté), rythme procédural.
    const wave = Math.sin(t * 8.6);
    const phrase = 0.72 + 0.28 * Math.sin(t * 1.7);
    const procedural = Math.min(1, Math.max(0, (0.05 + 0.8 * wave + 0.2 * Math.sin(t * 3.2)) * phrase));
    const useAudio = speaking && audio.active;
    const mouthTarget = !speaking ? 0 : useAudio ? audio.jawOpen : procedural;
    m.mouth = useAudio ? mouthTarget : ease(m.mouth, mouthTarget, dt, speaking ? 30 : 12);
    m.funnel = ease(m.funnel, useAudio ? audio.mouthFunnel : 0, dt, 14);
    m.pucker = ease(m.pucker, useAudio ? audio.mouthPucker : 0, dt, 14);
    const volume = useAudio ? audio.volume : speaking ? procedural * 0.6 : 0;

    // Clignement aléatoire toutes les 3 à 6 s, ~150 ms.
    let blink = 0;
    if (m.blinkStart === null && t >= m.nextBlink) {
      m.blinkStart = t;
      m.blinkDepth = Math.random() < 0.12 ? 0.75 : 1;
      m.nextBlink = t + 3 + Math.random() * 3;
    }
    if (m.blinkStart !== null) {
      const elapsed = t - m.blinkStart;
      const close = 0.06, hold = 0.03, open = 0.07;
      blink = m.blinkDepth * (elapsed < close
        ? smoothstep(elapsed, 0, close)
        : 1 - smoothstep(elapsed, close + hold, close + hold + open));
      if (elapsed >= close + hold + open) m.blinkStart = null;
    }

    const glowTarget = {
      idle: 0.32 + 0.12 * Math.sin(t * 1.3),
      listening: 0.85,
      thinking: 0.3 + 0.6 * (0.5 + 0.5 * Math.sin(t * 5.5)),
      speaking: 0.45 + 0.9 * volume,
    }[state];
    m.glow = ease(m.glow, glowTarget, dt, state === "thinking" ? 12 : 6);
    const tiltTarget = reducedMotion ? 0 : state === "listening" ? 0.4 + 0.05 * Math.sin(t * 0.9)
      : speaking ? 0.1 * Math.sin(t * 3.2) * m.mouth : 0.12 * Math.sin(t * 1.1);
    m.tilt = ease(m.tilt, tiltTarget, dt, 3);
    m.brow = ease(m.brow, state === "thinking" ? 0.3 + 0.15 * Math.sin(t * 2.3) : 0, dt, 4);
    m.smile = ease(m.smile, { idle: 0.4, listening: 0.3, thinking: 0.15, speaking: 0.1 }[state], dt, 2.2);
    m.throat = ease(m.throat, speaking ? m.mouth * (0.42 + 0.3 * Math.sin(t * 6.1) + 0.12 * Math.sin(t * 13.7)) : 0, dt, 14);
    const tension = speaking ? Math.min(1, m.mouth * 1.25) : 0;
    m.tension = ease(m.tension, tension, dt, tension > m.tension ? 8 : 3);

    const face = rig.face;
    if (face?.morphTargetInfluences) {
      const values = {
        jawOpen: m.mouth, mouthFunnel: m.funnel, mouthPucker: m.pucker,
        mouthSmileLeft: m.smile, mouthSmileRight: m.smile,
        eyeBlinkLeft: blink, eyeBlinkRight: blink, browInnerUp: m.brow,
        headTilt: m.tilt, throat: m.throat, neckTension: m.tension,
      };
      Object.entries(channels).forEach(([channel, { index }]) => { face.morphTargetInfluences[index] = values[channel]; });
    }
    if (painted.current && m.t - m.paintedAt >= PAINT_INTERVAL
      && (Math.abs(blink - m.lastBlink) > 0.015 || Math.abs(m.mouth - m.lastMouth) > 0.02)) {
      painted.current.paint(blink, m.mouth);
      m.paintedAt = m.t;
      m.lastBlink = blink;
      m.lastMouth = m.mouth;
    }

    // Mâchoire / mentonnière rigides : rotation pure, sans déformation élastique.
    if (rest.jaw) rest.jaw.object.rotation.x = rest.jaw.rotation.x + m.mouth * JAW_MAX_ANGLE;
    const breath = reducedMotion ? 0 : Math.sin(t * 1.6);
    if (rest.spine) rest.spine.object.rotation.x = rest.spine.rotation.x + breath * 0.006;
    if (rest.neck) rest.neck.object.rotation.x = rest.neck.rotation.x - breath * 0.004;
    if (rest.head) {
      rest.head.object.rotation.z = rest.head.rotation.z + m.tilt * 0.12;
      rest.head.object.rotation.y = rest.head.rotation.y + (reducedMotion ? 0 : 0.03 * Math.sin(t * 0.85));
    } else if (face) {
      face.rotation.y = reducedMotion ? 0 : 0.035 * Math.sin(t * 0.85);
      face.position.y = breath * 0.0035;
    }

    // Lueurs temporales : chaudes uniquement (palette noir et or).
    const color = GLOW_COLORS[state];
    rest.emissive.forEach(({ material, intensity }) => {
      material.emissiveIntensity = intensity * (0.4 + 1.4 * m.glow);
      material.emissive.lerp(color, 1 - Math.exp(-dt * 4));
    });
    glows.forEach((sprite) => {
      morphedPosition(face, sprite.userData.vertex, sprite.position).z += 0.03;
      const size = 0.05 + 0.07 * m.glow;
      sprite.scale.set(size, size, 1);
      sprite.material.opacity = 0.35 + 0.65 * m.glow;
      sprite.material.color.lerp(color, 1 - Math.exp(-dt * 4));
    });
    accent.value = ease(accent.value, speaking ? volume : 0, dt, 9);
  });

  return (
    <>
      <LightEnvironment enabled={pbr} />
      <primitive object={gltf.scene} dispose={null} />
    </>
  );
}

class AvatarErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Portrait 3D de ΣIRIUS (R3F). `state` : 'idle' | 'listening' | 'thinking' | 'speaking'.
 * `analyserRef` : AnalyserNode de la voix ; par défaut celui de la chaîne vocale de l'application.
 */
export default function SiriusAvatar3D({ state = "idle", speaking = false, analyserRef = voiceAnalyserRef }) {
  const avatarState = speaking ? "speaking" : STATES.has(state) ? state : "idle";
  const stateRef = useRef(avatarState);
  stateRef.current = avatarState;
  const [modelState, setModelState] = useState("loading");
  const handleReady = useMemo(() => (error) => {
    if (error) {
      console.error("Chargement de l’avatar ΣIRIUS impossible :", error);
      setModelState("failed");
    } else {
      setModelState("ready");
    }
  }, []);

  return (
    <div
      className="sirius-avatar-viewport"
      data-testid="sirius-avatar"
      data-state={modelState}
      data-avatar-state={avatarState}
      data-speaking={avatarState === "speaking" ? "true" : "false"}
      aria-label="Portrait animé de ΣIRIUS"
      role="img"
    >
      {modelState !== "failed" && (
        <AvatarErrorBoundary onError={handleReady}>
          <Canvas
            orthographic
            flat
            dpr={[1, 1.5]}
            shadows={false}
            gl={{ alpha: true, antialias: true }}
            camera={{ near: 0.1, far: 20 }}
            style={{ position: "absolute", inset: 0, visibility: modelState === "ready" ? "visible" : "hidden" }}
          >
            <PortraitCamera />
            <ambientLight intensity={0.6} color="#fff1dc" />
            <directionalLight position={[-3, 1.5, 3]} intensity={2.6} color="#ffaa33" />
            <directionalLight position={[3, 1, -2]} intensity={1.6} color="#ffd27a" />
            <Suspense fallback={null}>
              <AvatarModel stateRef={stateRef} analyserRef={analyserRef} onReady={handleReady} />
            </Suspense>
          </Canvas>
        </AvatarErrorBoundary>
      )}
      {modelState !== "ready" && <img src={POSTER_URL} alt="" draggable={false} style={POSTER_FRAME_STYLE} />}
    </div>
  );
}
