"use client";

import { Environment, Float, Lightformer, PerformanceMonitor, Sparkles } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, ExtrudeGeometry, LatheGeometry, MathUtils, Object3D, RepeatWrapping, SRGBColorSpace, Shape, Vector2, type Group, type InstancedMesh } from "three";

export type SceneProps = { lowPower: boolean; reduced: boolean; visible: boolean; onReady: () => void; onGiveUp: () => void };

/** 2 = full detail, 1 = reduced, 0 = minimal. The scene steps down by itself if frames come too slowly. */
type Quality = 0 | 1 | 2;
const PIXEL_RATIO: Record<Quality, [number, number]> = { 2: [1, 1.5], 1: [1, 1.25], 0: [1, 1] };
const SEGMENTS: Record<Quality, number> = { 2: 56, 1: 36, 0: 22 };
const DUST: Record<Quality, number> = { 2: 70, 1: 28, 0: 0 };
const TEETH: Record<Quality, number> = { 2: 20, 1: 14, 0: 9 };

const BRASS = "#c9a45c";
const CREAM = [243, 236, 224];
const GOLD = [201, 164, 92];
const WALNUT = [64, 44, 24];

/** Diagonal brass / cream / walnut stripes that tile seamlessly in both directions. */
function useStripeTexture() {
  const texture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(size, size);
    const bands = [GOLD, CREAM, WALNUT, CREAM];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const c = bands[Math.floor((((x + y) % size) / size) * bands.length)];
        const i = (y * size + x) * 4;
        image.data[i] = c[0]; image.data[i + 1] = c[1]; image.data[i + 2] = c[2]; image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const t = new CanvasTexture(canvas);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(2, 2.4);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function BarberPole({ quality, reduced }: { quality: Quality; reduced: boolean }) {
  const stripes = useStripeTexture();
  const cap = useMemo(() => {
    const profile = [[0, 0], [0.62, 0], [0.71, 0.04], [0.71, 0.13], [0.58, 0.23], [0.3, 0.31], [0.17, 0.37], [0, 0.4]].map(([x, y]) => new Vector2(x, y));
    return new LatheGeometry(profile, SEGMENTS[quality]);
  }, [quality]);
  useEffect(() => () => cap.dispose(), [cap]);

  const scroll = useRef(stripes); // a ref, because the texture is mutated every frame
  useFrame((_, delta) => {
    if (!reduced) scroll.current.offset.y -= Math.min(delta, 0.05) * 0.2; // the stripes climb, as on a real pole
  });

  return (
    <group rotation={[0, 0, 0.09]}>
      <mesh>
        <cylinderGeometry args={[0.58, 0.58, 4, SEGMENTS[quality], 1]} />
        {quality === 2 ? (
          <meshPhysicalMaterial map={stripes} roughness={0.38} metalness={0.05} clearcoat={0.7} clearcoatRoughness={0.12} />
        ) : (
          <meshStandardMaterial map={stripes} roughness={0.45} metalness={0.05} />
        )}
      </mesh>
      <mesh geometry={cap} position={[0, 2, 0]}>
        <meshStandardMaterial color={BRASS} metalness={1} roughness={0.28} />
      </mesh>
      <mesh geometry={cap} position={[0, -2, 0]} rotation={[Math.PI, 0, 0]}>
        <meshStandardMaterial color={BRASS} metalness={1} roughness={0.28} />
      </mesh>
      <mesh position={[0, 2.55, 0]}>
        <sphereGeometry args={[0.21, SEGMENTS[quality] / 2, SEGMENTS[quality] / 2]} />
        <meshStandardMaterial color={BRASS} metalness={1} roughness={0.2} />
      </mesh>
    </group>
  );
}

/** One half of a pair of scissors: a tapered blade, a shank and a finger ring. */
function ScissorHalf({ blade, side, z, ring, steel }: { blade: ExtrudeGeometry; side: 1 | -1; z: number; ring: number; steel: string }) {
  return (
    <group position={[0, 0, z]}>
      <mesh geometry={blade}>
        <meshStandardMaterial color={steel} metalness={0.8} roughness={0.3} envMapIntensity={2.2} />
      </mesh>
      <mesh position={[-0.4, 0, 0.02]}>
        <boxGeometry args={[0.55, 0.085, 0.04]} />
        <meshStandardMaterial color={steel} metalness={1} roughness={0.25} />
      </mesh>
      <mesh position={[-0.82, 0.03 * side, 0.02]}>
        <torusGeometry args={[0.31, 0.052, 12, ring]} />
        <meshStandardMaterial color={BRASS} metalness={1} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Scissors({ quality, reduced }: { quality: Quality; reduced: boolean }) {
  const upper = useRef<Group>(null);
  const lower = useRef<Group>(null);
  const blade = useMemo(() => {
    const s = new Shape();
    s.moveTo(-0.15, -0.17); s.lineTo(1.7, -0.1); s.lineTo(2.35, 0); s.lineTo(1.7, 0.2); s.lineTo(-0.15, 0.22); s.closePath();
    return new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
  }, []);
  useEffect(() => () => blade.dispose(), [blade]);

  useFrame(({ clock }) => {
    // A quick snip, a pause, another snip.
    const open = reduced ? 0.16 : 0.03 + 0.21 * Math.pow(0.5 + 0.5 * Math.sin(clock.elapsedTime * 2.3), 5);
    if (upper.current) upper.current.rotation.z = open;
    if (lower.current) lower.current.rotation.z = -open;
  });

  const ring = SEGMENTS[quality];
  return (
    <group>
      <group ref={upper}><ScissorHalf blade={blade} side={1} z={0.025} ring={ring} steel="#f1f4f8" /></group>
      <group ref={lower}><ScissorHalf blade={blade} side={-1} z={-0.025} ring={ring} steel="#dde2e9" /></group>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.2, 16]} />
        <meshStandardMaterial color={BRASS} metalness={1} roughness={0.25} />
      </mesh>
    </group>
  );
}

function Comb({ quality }: { quality: Quality }) {
  const teeth = useRef<InstancedMesh>(null);
  const count = TEETH[quality];
  useLayoutEffect(() => {
    const mesh = teeth.current;
    if (!mesh) return;
    const dummy = new Object3D();
    for (let i = 0; i < count; i++) {
      dummy.position.set(-0.68 + (i / (count - 1)) * 1.36, -0.22, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count]);

  return (
    <group>
      <mesh>
        <boxGeometry args={[1.5, 0.2, 0.07]} />
        <meshStandardMaterial color="#7a5733" roughness={0.38} metalness={0.2} envMapIntensity={1.5} />
      </mesh>
      <instancedMesh ref={teeth} args={[undefined, undefined, count]} key={count}>
        <boxGeometry args={[0.04, 0.3, 0.06]} />
        <meshStandardMaterial color="#7a5733" roughness={0.38} metalness={0.2} envMapIntensity={1.5} />
      </instancedMesh>
    </group>
  );
}

function Rig({ quality, reduced }: { quality: Quality; reduced: boolean }) {
  const root = useRef<Group>(null);
  const sway = useRef<Group>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const { width, height } = useThree((s) => s.viewport);

  // The canvas lets clicks through to the page, so follow the pointer from the window.
  useEffect(() => {
    if (reduced) return;
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [reduced]);

  const portrait = width < height;
  const scale = portrait ? Math.min(width / 7.6, 0.6) : Math.min(height / 7.6, 0.95);
  const x = portrait ? width * 0.27 : width * 0.19; // on phones, tucked to the right edge behind as little text as possible
  const y = portrait ? height * 0.1 : -height * 0.03; // a touch low, to clear the fixed header

  useFrame(({ clock }, delta) => {
    const r = root.current, s = sway.current;
    if (!r || !s) return;
    const dt = Math.min(delta, 0.05);
    const scroll = reduced ? 0 : Math.min(window.scrollY / window.innerHeight, 1);
    r.position.set(x, y + scroll * 1.1, 0);
    r.scale.setScalar(scale * (1 - scroll * 0.2));
    if (reduced) return;
    s.rotation.y = MathUtils.damp(s.rotation.y, pointer.current.x * 0.5 + Math.sin(clock.elapsedTime * 0.35) * 0.12 + scroll * 0.9, 2.5, dt);
    s.rotation.x = MathUtils.damp(s.rotation.x, pointer.current.y * 0.18, 2.5, dt);
  });

  return (
    <group ref={root}>
      <group ref={sway}>
        <BarberPole quality={quality} reduced={reduced} />
        <Float speed={reduced ? 0 : 1.3} rotationIntensity={0.25} floatIntensity={0.7}>
          <group position={[1.7, -0.95, 1]} rotation={[0.05, -0.12, 2.55]} scale={0.72}>
            <Scissors quality={quality} reduced={reduced} />
          </group>
        </Float>
        <Float speed={reduced ? 0 : 1.7} rotationIntensity={0.6} floatIntensity={0.9}>
          <group position={[1.75, 1.55, 0.6]} rotation={[0.15, -0.3, 0.4]} scale={0.8}>
            <Comb quality={quality} />
          </group>
        </Float>
      </group>
      {DUST[quality] > 0 && <Sparkles count={DUST[quality]} scale={[7.5, 6, 3.5]} size={2.2} speed={reduced ? 0 : 0.3} opacity={0.6} color="#e4c887" />}
    </group>
  );
}

export default function BarberScene({ lowPower, reduced, visible, onReady, onGiveUp }: SceneProps) {
  const [quality, setQuality] = useState<Quality>(lowPower ? 1 : 2);
  const stepDown = () => (quality === 0 ? onGiveUp() : setQuality((quality - 1) as Quality)); // even minimal is too slow: show the plain CSS pole

  return (
    <Canvas
      dpr={PIXEL_RATIO[quality]}
      camera={{ position: [0, 0, 8.5], fov: 38 }}
      gl={{ antialias: !lowPower, alpha: true, powerPreference: lowPower ? "low-power" : "high-performance" }}
      frameloop={!visible ? "never" : reduced ? "demand" : "always"}
      onCreated={onReady}
      style={{ pointerEvents: "none" }} // never block clicks on the page
    >
      <ambientLight intensity={0.3} color="#ffe9c8" />
      <directionalLight position={[3.5, 4.5, 5]} intensity={2.1} color="#ffdcae" />
      <pointLight position={[-4.5, 1.5, -2.5]} intensity={18} color="#8fb3ff" distance={14} />
      {/* A small warm "studio" made of light panels, so the brass has something to reflect and nothing needs downloading. */}
      <Environment resolution={lowPower ? 96 : 160} frames={1}>
        <color attach="background" args={["#0d0907"]} />
        <Lightformer form="rect" intensity={2.4} color="#fff0d6" position={[0, 5, 3]} scale={[8, 1.6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2} color="#ffb35c" position={[-5, 0, 2]} scale={[1.2, 7, 1]} target={[0, 0, 0]} />
        <Lightformer form="circle" intensity={1.6} color="#ffffff" position={[4.5, 2, -3]} scale={2.4} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={0.9} color="#e4c887" position={[0, -3, 4]} scale={3.5} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2.6} color="#d6e4ff" position={[4, -1, 5]} scale={[1.4, 5, 1]} target={[0, 0, 0]} />
      </Environment>
      <Rig quality={quality} reduced={reduced} />
      {!reduced && <PerformanceMonitor ms={250} iterations={6} onDecline={stepDown} />}
    </Canvas>
  );
}
