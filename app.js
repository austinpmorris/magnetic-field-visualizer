// Magnetic Field Visualizer 3D
import * as THREE from 'https://esm.sh/three@0.160.0';
import { OrbitControls } from 'https://esm.sh/three@0.160.0/examples/jsm/controls/OrbitControls.js';

// ─────────────────────────────────────────────
//  Constants
// ─────────────────────────────────────────────

const MAGNET_DEFAULTS = {
    'bar-magnet': { poleOffset: 50, bodyWidth: 22,  bodyHeight: 100 },
    'dipole':     { poleOffset: 0,  bodyWidth: 20,  bodyHeight: 20  },
    'wire':       { poleOffset: 0,  bodyWidth: 10,  bodyHeight: 80  },
    'solenoid':   { poleOffset: 0,  bodyWidth: 40,  bodyHeight: 120 },
    'horseshoe':  { poleOffset: 55, bodyWidth: 70,  bodyHeight: 80  },
    'cube':       { poleOffset: 20, bodyWidth: 40,  bodyHeight: 40  },
    'sphere':     { poleOffset: 0,  bodyWidth: 30,  bodyHeight: 30  },
};

// Shared materials (created once)
const MAT = {
    north:    new THREE.MeshStandardMaterial({ color: 0xe74c3c, roughness: 0.35, metalness: 0.1 }),
    south:    new THREE.MeshStandardMaterial({ color: 0x3498db, roughness: 0.35, metalness: 0.1 }),
    wire:     new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.3,  metalness: 0.4 }),
    gray:     new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.4,  metalness: 0.3 }),
    cube:     new THREE.MeshStandardMaterial({ color: 0x4183a8, roughness: 0.3,  metalness: 0.2 }),
    sphere:   new THREE.MeshStandardMaterial({ color: 0x3a8a3a, roughness: 0.4,  metalness: 0.1 }),
    solenoid: new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.3,  metalness: 0.5 }),
};


// ─────────────────────────────────────────────
//  Magnet class
// ─────────────────────────────────────────────
class Magnet {
    constructor(type, x, z, strength = 50) {
        this.id        = Math.random().toString(36).slice(2);
        this.type      = type;
        this.x         = x;
        this.y         = 0;
        this.z         = z;
        this.strength  = strength;
        this.rotationX = 0;
        this.rotationY = 0;
        this.rotationZ = 0;

        const d = MAGNET_DEFAULTS[type] || MAGNET_DEFAULTS['dipole'];
        this.poleOffset = d.poleOffset;
        this.bodyWidth  = d.bodyWidth;
        this.bodyHeight = d.bodyHeight;

        this._quat = new THREE.Quaternion();
        this.mesh  = null;
        this._buildMesh();
    }

    // ── Transforms ────────────────────────────

    _updateQuat() {
        const e = new THREE.Euler(this.rotationX, this.rotationY, this.rotationZ, 'YXZ');
        this._quat.setFromEuler(e);
    }

    _toLocalVec(wx, wy, wz) {
        const v = new THREE.Vector3(wx - this.x, wy - this.y, wz - this.z);
        return v.applyQuaternion(this._quat.clone().invert());
    }

    _toWorldVec(lv) {
        return lv.clone().applyQuaternion(this._quat);
    }

    // ── Field API ─────────────────────────────

    fieldAt(worldPos) {
        this._updateQuat();
        const l    = this._toLocalVec(worldPos.x, worldPos.y, worldPos.z);
        const norm = this.strength / 50;
        let local;
        switch (this.type) {
            case 'bar-magnet': local = this._barMagnetField(l, norm);  break;
            case 'dipole':     local = this._dipoleField(l, norm);     break;
            case 'wire':       local = this._wireField(l, norm);       break;
            case 'solenoid':   local = this._solenoidField(l, norm);   break;
            case 'horseshoe':  local = this._horseshoeField(l, norm);  break;
            case 'cube':       local = this._cubeField(l, norm);       break;
            case 'sphere':     local = this._sphereField(l, norm);     break;
            default:           local = new THREE.Vector3();
        }
        return this._toWorldVec(local);
    }

    // ── Physics (local frame, Y = dipole axis) ─

    _barMagnetField(l, norm) {
        const p  = this.poleOffset;
        const r1 = l.clone().sub(new THREE.Vector3(0,  p, 0));
        const r2 = l.clone().sub(new THREE.Vector3(0, -p, 0));
        const d1 = r1.length(), d2 = r2.length();
        if (d1 < 20 || d2 < 20) return new THREE.Vector3();
        const m = norm * 500;
        return r1.normalize().multiplyScalar(m / (d1 * d1))
                 .sub(r2.normalize().multiplyScalar(m / (d2 * d2)));
    }

    _dipoleField(l, norm) {
        const r2 = l.lengthSq();
        if (r2 < 900) return new THREE.Vector3(0, -norm, 0);
        const r  = Math.sqrt(r2);
        const r5 = r2 * r2 * r;
        const m  = norm * 50000;
        const x = l.x, y = l.y, z = l.z;
        return new THREE.Vector3(
            3 * m * x * y / r5,
            m * (3 * y * y - r2) / r5,
            3 * m * z * y / r5
        );
    }

    _wireField(l, norm) {
        const rho2 = l.x * l.x + l.z * l.z;
        if (rho2 < 100) return new THREE.Vector3();
        const mag = (norm * 1000) / rho2;
        const rho = Math.sqrt(rho2);
        return new THREE.Vector3(-l.z / rho * mag, 0, l.x / rho * mag);
    }

    _solenoidField(l, norm) {
        const hw  = this.bodyWidth  / 2;
        const hh  = this.bodyHeight / 2;
        const rho = Math.sqrt(l.x * l.x + l.z * l.z);
        if (rho < hw && Math.abs(l.y) < hh) return new THREE.Vector3(0, norm * 0.5, 0);
        if (l.lengthSq() < 900)              return new THREE.Vector3(0, norm * 0.3, 0);
        return this._dipoleField(l, norm * 0.5);
    }

    _horseshoeField(l, norm) {
        const gap = 55, armLen = 30;
        const pN  = new THREE.Vector3(-gap / 2, -armLen, 0);
        const pS  = new THREE.Vector3( gap / 2, -armLen, 0);
        const r1v = l.clone().sub(pN), r2v = l.clone().sub(pS);
        const d1  = r1v.length(), d2 = r2v.length();
        if (d1 < 18 || d2 < 18) return new THREE.Vector3();
        const m = norm * 500;
        return r1v.normalize().multiplyScalar(m / (d1 * d1))
                  .sub(r2v.normalize().multiplyScalar(m / (d2 * d2)));
    }

    _cubeField(l, norm) {
        const hs = this.bodyWidth / 2;
        if (Math.abs(l.x) < hs && Math.abs(l.y) < hs && Math.abs(l.z) < hs)
            return new THREE.Vector3(0, -norm * 0.3, 0);
        const r2 = l.lengthSq();
        const d  = this._dipoleField(l, norm * 0.85);
        if (r2 > (hs * 5) ** 2) return d;
        const fc = (norm * 150) / Math.max(r2, 400);
        d.y += (l.y < 0 ? -fc : fc) * 0.25;
        return d;
    }

    _sphereField(l, norm) {
        if (l.lengthSq() < (this.bodyWidth / 2) ** 2)
            return new THREE.Vector3(0, -norm * 0.33, 0);
        return this._dipoleField(l, norm);
    }

    // ── Seed points for field lines ───────────

    getSeedPoints3D(n = 10) {
        this._updateQuat();
        const seeds = [];

        if (this.type !== 'wire') {
            const nPoleLocal = this._nPoleLocalPos();
            const nPoleWorld = nPoleLocal.clone().applyQuaternion(this._quat)
                .add(new THREE.Vector3(this.x, this.y, this.z));
            const r = Math.max(this.bodyWidth, this.bodyHeight) * 0.35 + 14;

            // Fibonacci sphere
            const golden = Math.PI * (3 - Math.sqrt(5));
            for (let i = 0; i < n; i++) {
                const t   = i / Math.max(n - 1, 1);
                const inc = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * t)));
                const az  = golden * i;
                seeds.push(new THREE.Vector3(
                    nPoleWorld.x + r * Math.sin(inc) * Math.cos(az),
                    nPoleWorld.y + r * Math.cos(inc),
                    nPoleWorld.z + r * Math.sin(inc) * Math.sin(az)
                ));
            }
        }

        // Wire: ring in XZ plane
        if (this.type === 'wire') {
            const wr = this.bodyWidth / 2 + 18;
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2;
                seeds.push(new THREE.Vector3(
                    this.x + wr * Math.cos(a),
                    this.y,
                    this.z + wr * Math.sin(a)
                ));
            }
        }

        return seeds;
    }

    _nPoleLocalPos() {
        switch (this.type) {
            case 'bar-magnet':
            case 'dipole':   return new THREE.Vector3(0,  this.poleOffset || 15, 0);
            case 'solenoid': return new THREE.Vector3(0,  this.bodyHeight / 2,   0);
            case 'cube':     return new THREE.Vector3(0,  this.bodyWidth * 0.35, 0);
            case 'sphere':   return new THREE.Vector3(0,  this.bodyWidth * 0.3,  0);
            case 'horseshoe':return new THREE.Vector3(-27.5, 30, 0);
            default:         return new THREE.Vector3();
        }
    }

    // ── Mesh construction ─────────────────────

    _buildMesh() {
        this.mesh = new THREE.Group();
        this.mesh.userData.magnetId = this.id;

        switch (this.type) {
            case 'bar-magnet': this._buildBarMagnet(); break;
            case 'dipole':     this._buildDipole();    break;
            case 'wire':       this._buildWire();      break;
            case 'solenoid':   this._buildSolenoid();  break;
            case 'horseshoe':  this._buildHorseshoe(); break;
            case 'cube':       this._buildCube();      break;
            case 'sphere':     this._buildSphere();    break;
        }

        this.mesh.traverse(c => { c.userData.magnetId = this.id; });
        this._syncMeshTransform();
    }

    _addMesh(geo, mat, y = 0) {
        const m = new THREE.Mesh(geo, mat.clone());
        m.position.y = y;
        m.castShadow = true;
        this.mesh.add(m);
        return m;
    }

    _buildBarMagnet() {
        const hw = this.bodyWidth / 2, p = this.poleOffset;
        this._addMesh(new THREE.BoxGeometry(hw * 2, p, hw * 2), MAT.north,  p / 2);
        this._addMesh(new THREE.BoxGeometry(hw * 2, p, hw * 2), MAT.south, -p / 2);
    }

    _buildDipole() {
        const r   = this.bodyWidth / 2;
        const geo = new THREE.SphereGeometry(r, 32, 16);
        // North top half
        const gN  = new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const gS  = new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
        this._addMesh(gN, MAT.north);
        this._addMesh(gS, MAT.south);
    }

    _buildWire() {
        const r = this.bodyWidth, h = this.bodyHeight;
        this._addMesh(new THREE.CylinderGeometry(r, r, h, 32), MAT.wire);
    }

    _buildSolenoid() {
        const r = this.bodyWidth / 2, h = this.bodyHeight;
        // Outer shell
        this._addMesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true), MAT.solenoid);
        // Top and bottom caps
        this._addMesh(new THREE.RingGeometry(0, r, 32), MAT.north,  h / 2);
        this._addMesh(new THREE.RingGeometry(0, r, 32), MAT.south, -h / 2);
        // Coil rings
        for (let i = -3; i <= 3; i++) {
            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(r * 1.05, r * 0.1, 8, 32),
                MAT.solenoid.clone()
            );
            ring.position.y = i * (h / 8);
            ring.userData.magnetId = this.id;
            this.mesh.add(ring);
        }
    }

    _buildHorseshoe() {
        const gap = 55, armLen = 50, thick = 10;
        // Curved bridge + arms via TubeGeometry
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-gap / 2,  armLen / 4, 0),
            new THREE.Vector3(-gap / 2,  armLen / 2, 0),
            new THREE.Vector3(-gap / 2,  armLen / 2, 0),
            new THREE.Vector3( 0,         armLen,     0),
            new THREE.Vector3( gap / 2,  armLen / 2, 0),
            new THREE.Vector3( gap / 2,  armLen / 4, 0),
        ]);
        const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curve, 32, thick / 2, 8, false),
            MAT.gray.clone()
        );
        tube.userData.magnetId = this.id;
        this.mesh.add(tube);

        // N pole cap (left)
        const capN = new THREE.Mesh(
            new THREE.CylinderGeometry(thick / 2 + 2, thick / 2 + 2, 4, 16),
            MAT.north.clone()
        );
        capN.position.set(-gap / 2, 0, 0);
        capN.userData.magnetId = this.id;
        this.mesh.add(capN);

        // S pole cap (right)
        const capS = new THREE.Mesh(
            new THREE.CylinderGeometry(thick / 2 + 2, thick / 2 + 2, 4, 16),
            MAT.south.clone()
        );
        capS.position.set(gap / 2, 0, 0);
        capS.userData.magnetId = this.id;
        this.mesh.add(capS);
    }

    _buildCube() {
        const s = this.bodyWidth;
        const m = this._addMesh(new THREE.BoxGeometry(s, s, s), MAT.cube);
        // N/S face markers
        const fN = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.6, s * 0.6), MAT.north.clone());
        fN.position.y = s / 2 + 0.1;
        fN.rotation.x = -Math.PI / 2;
        fN.userData.magnetId = this.id;
        this.mesh.add(fN);
        const fS = fN.clone();
        fS.material = MAT.south.clone();
        fS.position.y = -s / 2 - 0.1;
        fS.rotation.x = Math.PI / 2;
        fS.userData.magnetId = this.id;
        this.mesh.add(fS);
    }

    _buildSphere() {
        const r  = this.bodyWidth / 2;
        const gN = new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, 0,          Math.PI / 2);
        const gS = new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
        this._addMesh(gN, MAT.sphere);
        this._addMesh(gS, MAT.north);

        // Equator ring
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(r, 1.5, 8, 64),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
        );
        ring.userData.magnetId = this.id;
        this.mesh.add(ring);
    }

    _syncMeshTransform() {
        this.mesh.position.set(this.x, this.y, this.z);
        this.mesh.rotation.set(this.rotationX, this.rotationY, this.rotationZ, 'YXZ');
    }

    setSelected(isSelected) {
        this.mesh.traverse(child => {
            if (child.isMesh && child.material) {
                child.material.emissive          = isSelected ? new THREE.Color(0x00d4ff) : new THREE.Color(0x000000);
                child.material.emissiveIntensity = isSelected ? 0.3 : 0;
            }
        });
    }
}


// ─────────────────────────────────────────────
//  MagneticFieldVisualizer3D
// ─────────────────────────────────────────────
class MagneticFieldVisualizer3D {
    constructor() {
        this.magnets         = [];
        this.selectedMagnet  = null;
        this.selectedType    = 'bar-magnet';
        this.arrowDensity    = 15;
        this.defaultStrength = 50;

        this.showArrows  = true;
        this.showHeatmap = false;
        this.showLines   = false;

        this._history   = [];
        this._redoStack = [];

        this._interactionState = 'idle';
        this._hitMagnet        = null;
        this._dragPointerStart = new THREE.Vector2();
        this._pointerHasMoved  = false;
        this._heatmapTimer     = null;

        this._setupScene();
        this._setupControls();
        this._setupEventListeners();
        this._startLoop();
    }

    // ── Scene setup ────────────────────────────

    _setupScene() {
        const slot = document.getElementById('canvasSlot');

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
        slot.appendChild(this.renderer.domElement);

        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x080c14);
        this.scene.fog         = new THREE.FogExp2(0x080c14, 0.0015);

        // Camera
        this.camera = new THREE.PerspectiveCamera(55, 1, 0.5, 3000);
        this.camera.position.set(0, 280, 480);
        this.camera.lookAt(0, 0, 0);

        // Lights
        this.scene.add(new THREE.AmbientLight(0x334466, 1.5));
        const sun = new THREE.DirectionalLight(0xffffff, 1.2);
        sun.position.set(200, 400, 200);
        sun.castShadow              = true;
        sun.shadow.camera.left      = -600;
        sun.shadow.camera.right     = 600;
        sun.shadow.camera.top       = 600;
        sun.shadow.camera.bottom    = -600;
        sun.shadow.mapSize.set(2048, 2048);
        this.scene.add(sun);
        this.scene.add(new THREE.HemisphereLight(0x223344, 0x111122, 0.6));

        // Grid
        const grid = new THREE.GridHelper(1200, 60, 0x1a2a44, 0x1a2a44);
        this.scene.add(grid);

        // Invisible ground plane for raycasting
        this._groundPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(4000, 4000),
            new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
        );
        this._groundPlane.rotation.x = -Math.PI / 2;
        this.scene.add(this._groundPlane);

        // Visualization layer groups
        this._layerArrows  = new THREE.Group(); this.scene.add(this._layerArrows);
        this._layerLines   = new THREE.Group(); this.scene.add(this._layerLines);
        this._layerHeatmap = new THREE.Group(); this.scene.add(this._layerHeatmap);

        // Raycaster
        this._raycaster = new THREE.Raycaster();
        this._pointer   = new THREE.Vector2();

        // Resize
        const resize = () => {
            const w = slot.clientWidth, h = slot.clientHeight;
            this.renderer.setSize(w, h);
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
        };
        resize();
        window.addEventListener('resize', resize);
    }

    _setupControls() {
        this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
        this.orbitControls.mouseButtons = {
            LEFT:   null,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT:  THREE.MOUSE.ROTATE,
        };
        this.orbitControls.touches     = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
        this.orbitControls.enableDamping = true;
        this.orbitControls.dampingFactor = 0.08;
        this.orbitControls.minDistance   = 40;
        this.orbitControls.maxDistance   = 1800;
        this.orbitControls.maxPolarAngle = Math.PI * 0.85;
        this.orbitControls.update();
    }

    // ── Event listeners ────────────────────────

    _setupEventListeners() {
        // Toolbar
        document.getElementById('magnetToolbar').addEventListener('click', (e) => {
            const btn = e.target.closest('.tool-btn');
            if (!btn) return;
            this.selectedType = btn.dataset.type;
            document.querySelectorAll('#magnetToolbar .tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });

        // Display modes
        document.getElementById('displayModes').addEventListener('click', (e) => {
            const btn = e.target.closest('.mode-btn');
            if (!btn) return;
            const mode = btn.dataset.mode;
            if (mode === 'arrows')  this.showArrows  = !this.showArrows;
            if (mode === 'heatmap') this.showHeatmap = !this.showHeatmap;
            if (mode === 'lines')   this.showLines   = !this.showLines;
            btn.classList.toggle('active');
            this._rebuildVisualization();
        });

        // Sliders
        document.getElementById('arrowDensity').addEventListener('input', (e) => {
            this.arrowDensity = parseInt(e.target.value);
            this._rebuildVisualization();
        });

        document.getElementById('defaultStrength').addEventListener('input', (e) => {
            this.defaultStrength = parseInt(e.target.value);
            document.getElementById('strengthValue').textContent = this.defaultStrength;
            if (this.selectedMagnet) {
                this.selectedMagnet.strength = this.defaultStrength;
                this._rebuildVisualization();
            }
        });

        // Height slider
        document.getElementById('heightSlider').addEventListener('input', (e) => {
            if (!this.selectedMagnet) return;
            const val = parseInt(e.target.value);
            document.getElementById('heightValue').textContent = val;
            this.selectedMagnet.y = val;
            this.selectedMagnet._syncMeshTransform();
            this._rebuildVisualization();
        });

        // Rotation sliders
        const bindRot = (id, axis) => {
            document.getElementById(id).addEventListener('input', (e) => {
                if (!this.selectedMagnet) return;
                const deg = parseInt(e.target.value);
                document.getElementById(id + 'Value').textContent = deg + '°';
                this.selectedMagnet[axis] = deg * Math.PI / 180;
                this.selectedMagnet._syncMeshTransform();
                this._rebuildVisualization();
            });
        };
        bindRot('rotX', 'rotationX');
        bindRot('rotY', 'rotationY');
        bindRot('rotZ', 'rotationZ');

        // Action buttons
        document.getElementById('deleteBtn').addEventListener('click', () => this.deleteSelected());
        document.getElementById('clearBtn').addEventListener('click',  () => this.clearAll());

        // Keyboard
        window.addEventListener('keydown', (e) => {
            const tag  = document.activeElement.tagName;
            if (tag === 'INPUT' || tag === 'SELECT') return;
            const ctrl = e.ctrlKey || e.metaKey;
            if (e.key === 'Delete' || e.key === 'Backspace') { this.deleteSelected(); }
            else if (ctrl && e.key === 'z')                  { e.preventDefault(); this._undo(); }
            else if (ctrl && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); this._redo(); }
            else if (ctrl && e.key === 'd')                  { e.preventDefault(); this._duplicate(); }
        });

        // Canvas pointer events (left-click only)
        const canvas = this.renderer.domElement;
        canvas.addEventListener('pointerdown',   e => this._onPointerDown(e));
        canvas.addEventListener('pointermove',   e => this._onPointerMove(e));
        canvas.addEventListener('pointerup',     e => this._onPointerUp(e));
        canvas.addEventListener('pointercancel', e => this._onPointerUp(e));
    }

    // ── Pointer interaction ────────────────────

    _getNDC(e) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        return new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width)  *  2 - 1,
            ((e.clientY - rect.top)  / rect.height) * -2 + 1
        );
    }

    _raycastGround(e) {
        this._pointer.copy(this._getNDC(e));
        this._raycaster.setFromCamera(this._pointer, this.camera);
        const hits = this._raycaster.intersectObject(this._groundPlane);
        return hits.length > 0 ? hits[0].point : null;
    }

    _findMagnetForObject(obj) {
        let o = obj;
        while (o) {
            if (o.userData?.magnetId) {
                return this.magnets.find(m => m.id === o.userData.magnetId) || null;
            }
            o = o.parent;
        }
        return null;
    }

    _onPointerDown(e) {
        if (e.button !== 0) return;
        this._dragPointerStart.set(e.clientX, e.clientY);
        this._lastClientY = e.clientY;
        this._pointerHasMoved = false;

        this._pointer.copy(this._getNDC(e));
        this._raycaster.setFromCamera(this._pointer, this.camera);
        const hits = this._raycaster.intersectObjects(this.scene.children, true);

        this._hitMagnet = null;
        for (const hit of hits) {
            const m = this._findMagnetForObject(hit.object);
            if (m) { this._hitMagnet = m; break; }
        }

        if (this._hitMagnet) {
            this._saveUndo();
            this._selectMagnet(this._hitMagnet);
            this._interactionState = 'potential-drag';
            const gp = this._raycastGround(e);
            this._dragOffset = gp
                ? new THREE.Vector3(this._hitMagnet.x - gp.x, 0, this._hitMagnet.z - gp.z)
                : new THREE.Vector3();
        } else {
            this._selectMagnet(null);
            this._interactionState = 'potential-place';
        }

        this.renderer.domElement.setPointerCapture(e.pointerId);
    }

    _onPointerMove(e) {
        const dx = e.clientX - this._dragPointerStart.x;
        const dy = e.clientY - this._dragPointerStart.y;
        if (dx * dx + dy * dy > 25) this._pointerHasMoved = true;

        if (this._interactionState === 'potential-drag' && this._pointerHasMoved) {
            this._interactionState = 'dragging-magnet';
            this.renderer.domElement.className = 'dragging-magnet';
        }

        if (this._interactionState === 'dragging-magnet' && this._hitMagnet) {
            if (e.shiftKey) {
                // Shift+drag: move along Y axis (vertical)
                const dy = -(e.clientY - this._lastClientY) * 1.2;
                this._hitMagnet.y += dy;
                this._hitMagnet._syncMeshTransform();
                // Update height slider if this magnet is selected
                if (this._hitMagnet === this.selectedMagnet) {
                    document.getElementById('heightSlider').value = Math.round(this._hitMagnet.y);
                    document.getElementById('heightValue').textContent = Math.round(this._hitMagnet.y);
                }
                this._rebuildVisualizationFast();
            } else {
                // Normal drag: move on XZ ground plane
                const gp = this._raycastGround(e);
                if (gp) {
                    this._hitMagnet.x = gp.x + this._dragOffset.x;
                    this._hitMagnet.z = gp.z + this._dragOffset.z;
                    this._hitMagnet._syncMeshTransform();
                    this._rebuildVisualizationFast();
                }
            }
        }
        this._lastClientY = e.clientY;
    }

    _onPointerUp(e) {
        if (e.button !== 0) return;

        if (!this._pointerHasMoved) {
            if (this._interactionState === 'potential-place') {
                const gp = this._raycastGround(e);
                if (gp) {
                    this._saveUndo();
                    this.addMagnet(this.selectedType, gp.x, gp.z);
                }
            }
            // potential-drag with no move = already selected in pointerdown
        }

        this._interactionState = 'idle';
        this._hitMagnet        = null;
        this.renderer.domElement.className = '';
        try { this.renderer.domElement.releasePointerCapture(e.pointerId); } catch (_) {}
    }

    // ── State management ───────────────────────

    _selectMagnet(m) {
        if (this.selectedMagnet) this.selectedMagnet.setSelected(false);
        this.selectedMagnet = m;
        if (m) m.setSelected(true);

        document.getElementById('deleteBtn').disabled = !m;
        document.getElementById('rotationPanel').classList.toggle('visible', !!m);

        if (m) {
            document.getElementById('defaultStrength').value     = m.strength;
            document.getElementById('strengthValue').textContent  = m.strength;
            document.getElementById('heightSlider').value        = Math.round(m.y);
            document.getElementById('heightValue').textContent   = Math.round(m.y);
            const toDeg = r => Math.round(r * 180 / Math.PI);
            document.getElementById('rotX').value = toDeg(m.rotationX);
            document.getElementById('rotY').value = toDeg(m.rotationY);
            document.getElementById('rotZ').value = toDeg(m.rotationZ);
            document.getElementById('rotXValue').textContent = toDeg(m.rotationX) + '°';
            document.getElementById('rotYValue').textContent = toDeg(m.rotationY) + '°';
            document.getElementById('rotZValue').textContent = toDeg(m.rotationZ) + '°';
        }
    }

    addMagnet(type, x, z) {
        const m = new Magnet(type, x, z, this.defaultStrength);
        this.magnets.push(m);
        this.scene.add(m.mesh);
        this._selectMagnet(m);
        this._rebuildVisualization();
    }

    deleteSelected() {
        if (!this.selectedMagnet) return;
        this._saveUndo();
        this.scene.remove(this.selectedMagnet.mesh);
        this.magnets = this.magnets.filter(m => m !== this.selectedMagnet);
        this._selectMagnet(null);
        this._rebuildVisualization();
    }

    clearAll() {
        if (!this.magnets.length) return;
        this._saveUndo();
        for (const m of this.magnets) this.scene.remove(m.mesh);
        this.magnets = [];
        this._selectMagnet(null);
        this._rebuildVisualization();
    }

    _duplicate() {
        if (!this.selectedMagnet) return;
        this._saveUndo();
        const src  = this.selectedMagnet;
        const copy = new Magnet(src.type, src.x + 40, src.z + 40, src.strength);
        copy.rotationX = src.rotationX;
        copy.rotationY = src.rotationY;
        copy.rotationZ = src.rotationZ;
        copy._syncMeshTransform();
        this.magnets.push(copy);
        this.scene.add(copy.mesh);
        this._selectMagnet(copy);
        this._rebuildVisualization();
    }

    // ── Undo / Redo ────────────────────────────

    _snapshot() {
        return this.magnets.map(m => ({
            type: m.type, x: m.x, y: m.y, z: m.z,
            rotationX: m.rotationX, rotationY: m.rotationY, rotationZ: m.rotationZ,
            strength: m.strength,
        }));
    }

    _restore(state) {
        for (const m of this.magnets) this.scene.remove(m.mesh);
        this.magnets = state.map(d => {
            const m = new Magnet(d.type, d.x, d.z, d.strength);
            m.y = d.y; m.rotationX = d.rotationX; m.rotationY = d.rotationY; m.rotationZ = d.rotationZ;
            m._syncMeshTransform();
            this.scene.add(m.mesh);
            return m;
        });
        this._selectMagnet(null);
        this._rebuildVisualization();
    }

    _saveUndo() {
        this._history.push(this._snapshot());
        if (this._history.length > 30) this._history.shift();
        this._redoStack.length = 0;
    }

    _undo() {
        if (!this._history.length) return;
        this._redoStack.push(this._snapshot());
        this._restore(this._history.pop());
    }

    _redo() {
        if (!this._redoStack.length) return;
        this._history.push(this._snapshot());
        this._restore(this._redoStack.pop());
    }

    // ── Physics ────────────────────────────────

    calculateTotalField(worldPos) {
        const result = new THREE.Vector3();
        for (const m of this.magnets) result.add(m.fieldAt(worldPos));
        return result;
    }

    // ── Visualization ──────────────────────────

    _clearGroup(group) {
        while (group.children.length) {
            const c = group.children[0];
            group.remove(c);
            c.geometry?.dispose();
            if (Array.isArray(c.material)) c.material.forEach(m => m.dispose());
            else c.material?.dispose();
        }
    }

    _rebuildVisualization() {
        if (!this.magnets.length) {
            this._clearGroup(this._layerArrows);
            this._clearGroup(this._layerLines);
            this._clearGroup(this._layerHeatmap);
            return;
        }
        if (this.showArrows)  this._buildArrows();  else this._clearGroup(this._layerArrows);
        if (this.showLines)   this._buildLines();   else this._clearGroup(this._layerLines);
        if (this.showHeatmap) this._buildHeatmap(); else this._clearGroup(this._layerHeatmap);
    }

    // Fast rebuild: arrows + lines only (heatmap is expensive, skip during drag)
    _rebuildVisualizationFast() {
        if (!this.magnets.length) return;
        if (this.showArrows) this._buildArrows();
        if (this.showLines)  this._buildLines();
        if (this.showHeatmap) {
            clearTimeout(this._heatmapTimer);
            this._heatmapTimer = setTimeout(() => this._buildHeatmap(), 150);
        }
    }

    // ── Arrow grid ─────────────────────────────

    _buildArrows() {
        this._clearGroup(this._layerArrows);

        const spacing = Math.max(30, 60 - this.arrowDensity * 2);
        const range   = 450;
        const positions = [];
        const colors    = [];
        const tmp       = new THREE.Vector3();
        const perpXZ    = new THREE.Vector3();

        for (let wx = -range; wx <= range; wx += spacing) {
            for (let wz = -range; wz <= range; wz += spacing) {
                tmp.set(wx, 1, wz);
                const b   = this.calculateTotalField(tmp);
                const mag = b.length();
                if (mag < 0.005) continue;

                const logMag = Math.log1p(mag * 8) / Math.log1p(8);
                const len    = logMag * 22 + 3;
                const dir    = b.clone().divideScalar(mag);

                const sx = wx, sy = 1, sz = wz;
                const ex = sx + dir.x * len, ey = sy + dir.y * len, ez = sz + dir.z * len;

                const t = Math.min(Math.sqrt(mag * 0.28), 1);
                const c = new THREE.Color().setHSL((1 - t) * 0.67, 0.85, 0.55);

                // Shaft
                positions.push(sx, sy, sz, ex, ey, ez);
                colors.push(c.r, c.g, c.b, c.r, c.g, c.b);

                // Arrowhead
                const hl = 5 + logMag * 3;
                // Perpendicular in XZ
                perpXZ.set(-dir.z, 0, dir.x);
                if (perpXZ.lengthSq() < 0.01) perpXZ.set(1, 0, 0);
                perpXZ.normalize().multiplyScalar(hl * 0.5);

                const back  = dir.clone().multiplyScalar(-hl);
                const hBase = new THREE.Vector3(ex, ey, ez).add(back);
                positions.push(ex, ey, ez, hBase.x + perpXZ.x, hBase.y + perpXZ.y, hBase.z + perpXZ.z);
                positions.push(ex, ey, ez, hBase.x - perpXZ.x, hBase.y - perpXZ.y, hBase.z - perpXZ.z);
                colors.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
            }
        }

        if (!positions.length) return;

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('color',    new THREE.Float32BufferAttribute(colors,    3));
        this._layerArrows.add(new THREE.LineSegments(
            geo,
            new THREE.LineBasicMaterial({ vertexColors: true })
        ));
    }

    // ── Field lines ────────────────────────────

    _buildLines() {
        this._clearGroup(this._layerLines);
        const mat = new THREE.LineBasicMaterial({ color: 0x00dcff, transparent: true, opacity: 0.7 });

        for (const m of this.magnets) {
            for (const seed of m.getSeedPoints3D(10)) {
                const pts = this._traceFieldLine(seed);
                if (pts.length < 3) continue;
                const geo = new THREE.BufferGeometry().setFromPoints(pts);
                this._layerLines.add(new THREE.Line(geo, mat));
            }
        }
    }

    _traceFieldLine(seed, maxSteps = 300, stepSize = 5) {
        const pts  = [seed.clone()];
        let   p    = seed.clone();
        const tmp  = new THREE.Vector3();
        const limit = 700;

        for (let i = 0; i < maxSteps; i++) {
            const f1 = this._normField(p);
            if (!f1) break;
            const f2 = this._normField(tmp.copy(p).addScaledVector(f1, stepSize / 2));
            if (!f2) break;
            const f3 = this._normField(tmp.copy(p).addScaledVector(f2, stepSize / 2));
            if (!f3) break;
            const f4 = this._normField(tmp.copy(p).addScaledVector(f3, stepSize));
            if (!f4) break;

            p = new THREE.Vector3(
                p.x + stepSize / 6 * (f1.x + 2*f2.x + 2*f3.x + f4.x),
                p.y + stepSize / 6 * (f1.y + 2*f2.y + 2*f3.y + f4.y),
                p.z + stepSize / 6 * (f1.z + 2*f2.z + 2*f3.z + f4.z)
            );

            if (Math.abs(p.x) > limit || Math.abs(p.y) > limit || Math.abs(p.z) > limit) break;
            pts.push(p.clone());
        }
        return pts;
    }

    _normField(pos) {
        const b   = this.calculateTotalField(pos);
        const mag = b.length();
        if (mag < 0.004) return null;
        return b.divideScalar(mag);
    }

    // ── Heatmap ────────────────────────────────

    _buildHeatmap() {
        this._clearGroup(this._layerHeatmap);
        const res  = 40;
        const size = 900;
        const geo  = new THREE.PlaneGeometry(size, size, res, res);
        geo.rotateX(-Math.PI / 2);

        const pos  = geo.attributes.position.array;
        const cnt  = pos.length / 3;
        const col  = new Float32Array(cnt * 3);

        const tmp = new THREE.Vector3();
        for (let i = 0; i < cnt; i++) {
            tmp.set(pos[i*3], 0, pos[i*3+2]);
            const b = this.calculateTotalField(tmp);
            const t = Math.min(Math.sqrt(b.length() * 0.28), 1);
            const c = new THREE.Color().setHSL((1 - t) * 0.67, 0.95, 0.55);
            col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
        }

        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            vertexColors: true, transparent: true, opacity: 0.7, side: THREE.DoubleSide
        }));
        mesh.position.y = -0.5;
        this._layerHeatmap.add(mesh);
    }

    // ── Animation loop ─────────────────────────

    _startLoop() {
        const loop = () => {
            this.orbitControls.update();
            this.renderer.render(this.scene, this.camera);
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }
}

// Boot
document.addEventListener('DOMContentLoaded', () => {
    new MagneticFieldVisualizer3D();
});
