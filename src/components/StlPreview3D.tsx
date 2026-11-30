import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { StlGenerationResult } from '../lib/stlGenerator';

interface StlPreview3DProps {
  stlResult: StlGenerationResult;
  baseColor: string;
  reliefColor: string;
  inverted: boolean;
}

export function StlPreview3D({
  stlResult,
  baseColor,
  reliefColor,
  inverted,
}: StlPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError('WebGL is unavailable in this browser. You can still download the Binary STL file.');
      return;
    }

    setWebglError(null);
    const width = container.clientWidth || 380;
    const height = container.clientHeight || 340;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const maxDim = Math.max(stlResult.dimensionsMm.width, stlResult.dimensionsMm.height, 40);
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.5, maxDim * 20);
    camera.position.set(0, -maxDim * 0.95, maxDim * 1.15);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = maxDim * 0.45;
    controls.maxDistance = maxDim * 4.5;
    controls.target.set(0, 0, stlResult.dimensionsMm.depth / 2);
    controls.update();
    controlsRef.current = controls;

    // Studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(maxDim * 1.2, -maxDim * 1.1, maxDim * 2.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    rimLight.position.set(-maxDim * 1.4, maxDim * 1.3, maxDim * 1.2);
    scene.add(rimLight);

    // Subtle build-plate grid
    const gridSize = Math.ceil((maxDim * 1.8) / 10) * 10;
    const grid = new THREE.GridHelper(gridSize, Math.max(6, Math.round(gridSize / 10)), 0x475569, 0x334155);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.05;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.25;
    }
    scene.add(grid);

    // Split vertices by partId (0 = base plate, 1 = raised relief)
    const verts = stlResult.vertices;
    const parts = stlResult.parts;
    const baseVerts: number[] = [];
    const reliefVerts: number[] = [];

    for (let t = 0; t < parts.length; t++) {
      const target = parts[t] === 0 ? baseVerts : reliefVerts;
      const offset = t * 9;
      for (let k = 0; k < 9; k++) {
        target.push(verts[offset + k]!);
      }
    }

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const effectiveBaseHex = inverted ? reliefColor : baseColor;
    const effectiveReliefHex = inverted ? baseColor : reliefColor;

    if (baseVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(baseVerts, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(effectiveBaseHex || '#f8fafc'),
        roughness: 0.42,
        metalness: 0.06,
      });
      scene.add(new THREE.Mesh(geo, mat));
      geometries.push(geo);
      materials.push(mat);
    }

    if (reliefVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(reliefVerts, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(effectiveReliefHex || '#0f172a'),
        roughness: 0.35,
        metalness: 0.1,
      });
      scene.add(new THREE.Mesh(geo, mat));
      geometries.push(geo);
      materials.push(mat);
    }

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
    };
  }, [stlResult, baseColor, reliefColor, inverted]);

  const handleResetView = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const maxDim = Math.max(stlResult.dimensionsMm.width, stlResult.dimensionsMm.height, 40);
    camera.position.set(0, -maxDim * 0.95, maxDim * 1.15);
    controls.target.set(0, 0, stlResult.dimensionsMm.depth / 2);
    controls.update();
  };

  if (webglError) {
    return <div className="stl-preview-fallback">{webglError}</div>;
  }

  return (
    <div className="stl-preview-shell">
      <div ref={containerRef} className="stl-preview-canvas" />
      <div className="stl-preview-overlay-bar">
        <span className="stl-hint">Drag to orbit · Scroll to zoom</span>
        <button type="button" className="btn-ghost-xs" onClick={handleResetView}>
          Reset view
        </button>
      </div>
    </div>
  );
}
