import { useEffect, useRef, useState } from "react";
import {
  AmbientLight, CanvasTexture, DirectionalLight, HemisphereLight, MathUtils,
  OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = `${process.env.PUBLIC_URL || ""}/avatars/sirius-mature-parle.glb`;
const POSTER_URL = `${process.env.PUBLIC_URL || ""}/avatars/sirius-mature.png`;

// Cadre commun au modèle et à l'image de secours, exprimé en fractions de la hauteur d'origine.
const MODEL_HEIGHT = 2.77;
const POSTER_ASPECT = 3 / 2;
const HEAD_FRAME = { width: 0.53, height: 0.64, centerY: 0.31 };
const POSTER_FRAME_STYLE = {
  width: `min(${100 * POSTER_ASPECT / HEAD_FRAME.width}cqw, ${100 * POSTER_ASPECT / HEAD_FRAME.height}cqh)`,
  transform: `translate(-50%, -${100 * HEAD_FRAME.centerY}%)`,
};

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

function smoothstep(value, min, max) {
  return MathUtils.smoothstep(value, min, max);
}

export default function SiriusAvatar({ speaking = false }) {
  const hostRef = useRef(null);
  const speakingRef = useRef(speaking);
  const [modelState, setModelState] = useState("loading");
  speakingRef.current = speaking;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let frame = 0;
    let renderer;
    let portrait;
    let texture;
    let originalTexture;
    let observer;
    const scene = new Scene();
    scene.add(new AmbientLight(0xffefd7, 1.15));
    scene.add(new HemisphereLight(0xfff4e4, 0x1c1810, 1.5));
    const keyLight = new DirectionalLight(0xffe6bd, 3.2);
    keyLight.position.set(-2.2, 2.7, 4);
    scene.add(keyLight);
    const fillLight = new DirectionalLight(0xf3e6d2, 2.1);
    fillLight.position.set(2.5, 0.2, 3);
    scene.add(fillLight);
    const camera = new OrthographicCamera();
    camera.position.set(0, MODEL_HEIGHT * (0.5 - HEAD_FRAME.centerY), 6);

    const resize = () => {
      if (!renderer) return;
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      const aspect = width / height;
      const halfHeight = MODEL_HEIGHT / 2 * Math.max(HEAD_FRAME.height, HEAD_FRAME.width / aspect);
      const halfWidth = halfHeight * aspect;
      camera.left = -halfWidth;
      camera.right = halfWidth;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
    };

    const disposePortrait = () => {
      if (!portrait?.isMesh) return;
      portrait.geometry.dispose();
      portrait.material.dispose();
      const source = originalTexture ?? portrait.material.map;
      source?.image?.close?.();
      source?.dispose();
      portrait = null;
    };

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      texture?.dispose();
      disposePortrait();
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer?.domElement.remove();
    };

    const init = async () => {
      try {
        renderer = new WebGLRenderer({ alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.outputColorSpace = SRGBColorSpace;
        host.prepend(renderer.domElement);
        resize();
        if (window.ResizeObserver) {
          observer = new window.ResizeObserver(resize);
          observer.observe(host);
        } else {
          window.addEventListener("resize", resize);
        }

        const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
        portrait = gltf.scene.getObjectByName("SIRIUS");
        if (disposed) {
          disposePortrait();
          return;
        }
        const targets = portrait?.morphTargetDictionary;
        if (!portrait?.isMesh || !["glotte", "muscles_cou", "parole", "inclinaison", "clignement"]
          .every((name) => Number.isInteger(targets?.[name]))) {
          throw new Error("Le modèle ΣIRIUS n'inclut pas les morphs de la glotte et du cou.");
        }
        scene.add(gltf.scene);

        const { naturalLids = [], closedEyes = [], mouthFrames = [] } = portrait.userData;
        const [lids, mouths] = await Promise.all([decodeCrops(closedEyes), decodeCrops(mouthFrames)]);
        if (disposed) return;
        originalTexture = portrait.material.map;
        const originalImage = originalTexture?.image;
        if (originalImage && naturalLids.length) {
          const canvas = document.createElement("canvas");
          canvas.width = originalImage.width;
          canvas.height = originalImage.height;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Impossible de préparer la texture du visage de ΣIRIUS.");
          const baseImage = removeBlueHalo(originalImage);
          texture = new CanvasTexture(canvas);
          texture.flipY = originalTexture.flipY;
          texture.colorSpace = originalTexture.colorSpace;
          portrait.material.map = texture;
          portrait.material.needsUpdate = true;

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
                const fade = smoothstep(blink, 0, 0.55);
                context.save();
                context.beginPath();
                context.rect(crop.x, crop.y, crop.image.width, crop.image.height);
                eye.forEach(([x, top], i) => i === 0 ? context.moveTo(x, top) : context.lineTo(x, top));
                [...eye].reverse().forEach(([x, , bottom]) => context.lineTo(x, bottom));
                context.closePath();
                context.clip("evenodd");
                context.globalAlpha = fade;
                context.drawImage(crop.image, crop.x, crop.y);
                context.restore();

                context.save();
                context.beginPath();
                eye.forEach(([x, top], i) => i === 0 ? context.moveTo(x, top - 1) : context.lineTo(x, top - 1));
                [...edge].reverse().forEach(([x, y]) => context.lineTo(x, y));
                context.closePath();
                context.clip();
                context.drawImage(crop.image, crop.x, crop.y);
                context.restore();
                if (blink < 0.97) {
                  context.beginPath();
                  edge.forEach(([x, y], i) => i === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
                  context.strokeStyle = `rgba(28, 16, 12, ${0.55 * Math.sin(Math.PI * blink)})`;
                  context.lineWidth = 1.6;
                  context.lineCap = "round";
                  context.stroke();
                }
              });
            }
            texture.needsUpdate = true;
          };

          let previousBlink = -1;
          let previousMouth = -1;
          let previousTime = 0;
          const draw = (now) => {
            frame = requestAnimationFrame(draw);
            const t = now / 1000;
            const dt = Math.min(previousTime ? (now - previousTime) / 1000 : 1 / 60, 0.1);
            previousTime = now;
            const activeSpeech = speakingRef.current;
            const wave = Math.sin(t * 8.6);
            const phrase = 0.72 + 0.28 * Math.sin(t * 1.7);
            const speech = activeSpeech ? Math.min(1, Math.max(0, (0.05 + 0.8 * wave + 0.2 * Math.sin(t * 3.2)) * phrase)) : 0;
            let blink = 0;
            if (blinkStart === null && t >= nextBlink) {
              blinkStart = t;
              blinkDepth = Math.random() < 0.12 ? 0.72 + Math.random() * 0.15 : 1;
              nextBlink = t + 2.2 + Math.random() * 4.5;
            }
            if (blinkStart !== null) {
              const elapsed = t - blinkStart;
              const close = 0.075, hold = 0.045, open = 0.15;
              const closing = smoothstep(elapsed, 0, close);
              const opening = 1 - smoothstep(elapsed, close + hold, close + hold + open);
              blink = blinkDepth * (elapsed < close ? closing * closing : opening);
              if (elapsed >= close + hold + open) blinkStart = null;
            }
            if (Math.abs(blink - previousBlink) > 0.015 || Math.abs(speech - previousMouth) > 0.02) {
              paint(blink, speech);
              previousBlink = blink;
              previousMouth = speech;
            }
            const influences = portrait.morphTargetInfluences;
            influences[targets.parole] = 0;
            influences[targets.glotte] += ((activeSpeech
              ? speech * (0.42 + 0.3 * Math.sin(t * 6.1) + 0.12 * Math.sin(t * 13.7))
              : 0) - influences[targets.glotte]) * (1 - Math.exp(-dt * 14));
            const tension = activeSpeech ? Math.min(1, speech * 1.25) : 0;
            influences[targets.muscles_cou] += (tension - influences[targets.muscles_cou])
              * (1 - Math.exp(-dt * (tension > influences[targets.muscles_cou] ? 8 : 3)));
            influences[targets.inclinaison] = activeSpeech
              ? 0.1 * Math.sin(t * 3.2) * speech
              : 0.12 * Math.sin(t * 1.1);
            influences[targets.clignement] = 0;
            renderer.render(scene, camera);
          };
          let blinkStart = null;
          let blinkDepth = 1;
          let nextBlink = 2.4 + Math.random() * 3;
          setModelState("ready");
          resize();
          frame = requestAnimationFrame(draw);
          return;
        }

        setModelState("ready");
        const draw = (now) => {
          frame = requestAnimationFrame(draw);
          renderer.render(scene, camera);
        };
        frame = requestAnimationFrame(draw);
      } catch (error) {
        if (!disposed) {
          console.error("Chargement de l’avatar ΣIRIUS impossible :", error);
          dispose();
          setModelState("failed");
        }
      }
    };

    void init();
    return dispose;
  }, []);

  return (
    <div
      ref={hostRef}
      className="sirius-avatar-viewport"
      data-testid="sirius-avatar"
      data-state={modelState}
      data-speaking={speaking ? "true" : "false"}
      aria-label="Portrait animé de ΣIRIUS"
      role="img"
    >
      {modelState !== "ready" && <img src={POSTER_URL} alt="" draggable={false} style={POSTER_FRAME_STYLE} />}
    </div>
  );
}
