/* ----------------------------------------------------
   VELOCE 2D RACING ENGINE - MAIN APPLICATION CONTROLLER
---------------------------------------------------- */

class GameApp {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        
        // Pause/Simulation states
        this.isPaused = false;
        this.gameMode = 'menu'; // 'menu', 'sandbox', 'timetrial', 'race', 'taxi', 'stealth'
        
        // Taxi Mode state variables
        this.taxiState = 'searching';
        this.taxiPassenger = null;
        this.taxiScore = 0;

        // Stealth Mode state variables
        this.terminals = [];
        this.keycard = null;
        this.serverDataStolen = false;
        this.alertLevel = 0;
        this.missionComplete = false;
        
        // Physics and Track Managers
        this.editor = new TrackEditor();
        this.physics = new PhysicsManager();
        
        // Entities
        this.playerCar = null;
        this.aiCars = [];
        this.aiSpeedMultiplier = 0.9;
        
        // Camera systems
        this.cameraX = 400;
        this.cameraY = 300;
        this.zoom = 1.0;
        this.cameraShake = 0;

        // Cyberpunk rain and weather system
        this.rainDrops = [];
        this.maxRainDrops = 110;

        // Live Leaderboard state
        this.leaderboard = [];
        
        // Editor tools
        this.activeTool = 'road';
        this.brushSize = 60;
        this.isPainting = false;
        
        // Sandbox camera panning (Shift + Drag)
        this.isPanning = false;
        this.panStartX = 0;
        this.panStartY = 0;
        
        // Timers & Stats
        this.lapStartTime = 0;
        this.elapsedLapTime = 0;
        this.bestLapTime = Infinity;
        this.completedLaps = 0;
        this.totalLaps = 3;
        this.lapCheckpointsHit = new Set();
        
        // Initialize systems
        this.setupCanvasSize();
        this.resetPlayerCar();
        this.ui = new UIController(this);
        
        // Preload default track
        this.loadTrackPreset('oval');
        
        // Register shake globally for physics crashes
        window.triggerCameraShake = (intensity) => {
            this.cameraShake = Math.max(this.cameraShake, intensity);
        };
        
        this.setupKeyboardListeners();
        this.setupMouseListeners();
        
        // Start Game loop
        this.lastTime = performance.now();
        this.tick();
    }

    setupCanvasSize() {
        const resize = () => {
            const rect = this.canvas.parentNode.getBoundingClientRect();
            this.canvas.width = rect.width;
            this.canvas.height = rect.height;
            
            // Draw once after resize
            if (this.editor) this.editor.rebuildDisplayCanvas();
        };
        window.addEventListener('resize', resize);
        resize();
    }

    resetPlayerCar() {
        const spawn = this.editor.playerSpawn;
        this.playerCar = new Car(spawn.x, spawn.y, spawn.angle, true, '#ff007f');
        if (this.gameMode === 'taxi') {
            this.playerCar.isTaxi = true;
        }
        
        // Force UI sliders sync on current car properties
        const syncSlider = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = value;
        };
        syncSlider('cfg-engine-power', this.playerCar.config.enginePower);
        syncSlider('cfg-max-speed', this.playerCar.config.maxSpeed);
        syncSlider('cfg-weight', this.playerCar.config.weight);
        syncSlider('cfg-steer-speed', this.playerCar.config.steerSpeed);
        syncSlider('cfg-drift-factor', this.playerCar.config.driftFactor);
        syncSlider('cfg-brake-force', this.playerCar.config.brakeForce);

        // Reset game stats
        this.lapStartTime = performance.now();
        this.elapsedLapTime = 0;
        this.completedLaps = 0;
        this.lapCheckpointsHit.clear();
    }

    spawnAICars(count) {
        this.aiCars = [];
        if (count <= 0) return;
        
        const colors = ['#00f0ff', '#39ff14', '#ffff00', '#ff9900', '#cc00ff'];
        for (let i = 0; i < count; i++) {
            let ax, ay, aAngle;
            if (this.editor.aiSpawns && this.editor.aiSpawns[i]) {
                ax = this.editor.aiSpawns[i].x;
                ay = this.editor.aiSpawns[i].y;
                aAngle = this.editor.aiSpawns[i].angle;
            } else {
                const spawn = this.editor.playerSpawn;
                const angleOffset = spawn.angle + Math.PI;
                const distance = 40 * (i + 1);
                ax = spawn.x + Math.cos(angleOffset) * distance;
                ay = spawn.y + Math.sin(angleOffset) * distance;
                aAngle = spawn.angle;
            }
            const color = colors[i % colors.length];
            const ai = new AICar(ax, ay, aAngle, color);
            ai.aiSpeedMultiplier = this.aiSpeedMultiplier;
            ai.targetCheckpointIdx = 0;
            this.aiCars.push(ai);
        }
    }

    loadTrackPreset(presetName) {
        this.editor.loadPreset(presetName);
        this.physics.clear();
        this.resetPlayerCar();
        
        // Spawn AI Cars to match UI setting
        let aiCount = parseInt(document.getElementById('cfg-ai-count').value);
        if (presetName === 'cybersec_hq') {
            aiCount = this.editor.aiSpawns ? this.editor.aiSpawns.length : 4;
        }
        this.spawnAICars(aiCount);
        
        // Reset camera instantly to spawn point
        this.cameraX = this.editor.playerSpawn.x;
        this.cameraY = this.editor.playerSpawn.y;
        this.zoom = 1.0;

        // Auto-Theme Switching for the new maps to wow the user!
        if (presetName === 'figure8') {
            const btn = document.querySelector('.theme-btn[data-theme="tundra"]');
            if (btn && !btn.classList.contains('active')) {
                btn.click();
            }
        } else if (presetName === 'snake') {
            const btn = document.querySelector('.theme-btn[data-theme="desert"]');
            if (btn && !btn.classList.contains('active')) {
                btn.click();
            }
        } else if (presetName === 'city') {
            const btn = document.querySelector('.theme-btn[data-theme="cyberpunk"]');
            if (btn && !btn.classList.contains('active')) {
                btn.click();
            }
        } else if (presetName === 'cybersec_hq') {
            const btn = document.querySelector('.theme-btn[data-theme="cyberpunk"]');
            if (btn && !btn.classList.contains('active')) {
                btn.click();
            }
        }
        
        if (this.ui) {
            this.ui.showToast(`Đã tải bản đồ: ${document.getElementById('track-presets').options[document.getElementById('track-presets').selectedIndex].text}`);
        }
    }

    setGameMode(mode) {
        this.gameMode = mode;
        this.resetPlayerCar();
        
        if (mode === 'taxi') {
            this.playerCar.isTaxi = true;
            this.spawnAICars(0); // Clear AI cars for taxi mode
            this.taxiPassenger = null;
            this.taxiState = 'searching';
            this.taxiScore = 0;
            this.spawnTaxiPassenger();
        } else if (mode === 'stealth') {
            if (this.playerCar) this.playerCar.isTaxi = false;
            // Force spawn exact number of guards
            const aiCount = this.editor.aiSpawns ? this.editor.aiSpawns.length : 4;
            this.spawnAICars(aiCount);
            
            // Reset stealth state variables
            this.serverDataStolen = false;
            this.alertLevel = 0;
            this.missionComplete = false;
            if (this.keycard) this.keycard.collected = false;
            if (this.terminals) {
                this.terminals.forEach(t => t.hacked = false);
            }
        } else {
            if (this.playerCar) this.playerCar.isTaxi = false;
            
            const aiCountInput = document.getElementById('cfg-ai-count');
            if (mode === 'race') {
                // Force spawn at least 2 AI cars
                if (parseInt(aiCountInput.value) === 0) {
                    aiCountInput.value = 2;
                    document.getElementById('val-ai-count').textContent = 2;
                }
                this.spawnAICars(parseInt(aiCountInput.value));
            } else if (mode === 'timetrial') {
                this.spawnAICars(0); // No AI in time trial
            } else {
                // Sandbox count stays matching slider
                this.spawnAICars(parseInt(aiCountInput.value));
            }
        }
    }

    setupKeyboardListeners() {
        const keys = {};
        
        window.addEventListener('keydown', (e) => {
            keys[e.code] = true;
            this.handleKeyStates(keys);
            
            // Manual Reset shortcut
            if (e.code === 'KeyR') {
                if (this.gameMode === 'stealth') {
                    if (this.playerCar && this.playerCar.hp > 0 && this.playerCar.ammo < this.playerCar.maxAmmo && !this.playerCar.isReloading) {
                        this.playerCar.isReloading = true;
                        this.playerCar.reloadTimer = 90; // 1.5 seconds at 60fps
                        this.ui.showToast("Đang nạp đạn... (1.5s)");
                    }
                } else {
                    this.resetPlayerCar();
                    this.ui.showToast('Đã khôi phục xe đua về vạch xuất phát!');
                }
            }

            // Interaction terminal hacking shortcut
            if (e.code === 'Space') {
                if (this.gameMode === 'stealth') {
                    this.attemptTerminalHack();
                }
            }
        });
        
        window.addEventListener('keyup', (e) => {
            keys[e.code] = false;
            this.handleKeyStates(keys);
        });
    }

    handleKeyStates(keys) {
        if (!this.playerCar) return;

        this.playerCar.controls.forward = !!(keys['ArrowUp'] || keys['KeyW']);
        this.playerCar.controls.backward = !!(keys['ArrowDown'] || keys['KeyS']);
        this.playerCar.controls.left = !!(keys['ArrowLeft'] || keys['KeyA']);
        this.playerCar.controls.right = !!(keys['ArrowRight'] || keys['KeyD']);
        this.playerCar.controls.handbrake = !!(keys['Space']);
        this.playerCar.controls.nitro = !!(keys['ShiftLeft'] || keys['ShiftRight']);
    }

    setupMouseListeners() {
        const getMouseWorldPos = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            
            // Reverse camera transformations to get world coordinates
            const wx = (mx - this.canvas.width / 2) / this.zoom + this.cameraX;
            const wy = (my - this.canvas.height / 2) / this.zoom + this.cameraY;
            return { x: wx, y: wy, screenX: mx, screenY: my };
        };

        // Editor tools selection
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.activeTool = btn.getAttribute('data-tool');
            });
        });

        // Mouse Down: Start Paint or Pan or Fire weapon
        this.canvas.addEventListener('mousedown', (e) => {
            const pos = getMouseWorldPos(e);
            
            // Mouse aiming position sync
            this.mouseWorldX = pos.x;
            this.mouseWorldY = pos.y;
            
            if (this.gameMode === 'stealth') {
                if (e.button === 0) { // Left Click
                    this.firePlayerWeapon();
                }
                e.preventDefault();
            } else if (e.shiftKey || e.button === 2 || this.gameMode !== 'sandbox') {
                // Panning mode
                this.isPanning = true;
                this.panStartX = pos.screenX;
                this.panStartY = pos.screenY;
                e.preventDefault();
            } else {
                // Paint mode (only in sandbox)
                this.isPainting = true;
                this.applyEditorTool(pos.x, pos.y);
            }
        });

        // Mouse Move
        this.canvas.addEventListener('mousemove', (e) => {
            const pos = getMouseWorldPos(e);
            
            // Mouse aiming position sync on movement
            this.mouseWorldX = pos.x;
            this.mouseWorldY = pos.y;
            
            if (this.isPanning) {
                const dx = pos.screenX - this.panStartX;
                const dy = pos.screenY - this.panStartY;
                this.cameraX -= dx / this.zoom;
                this.cameraY -= dy / this.zoom;
                this.panStartX = pos.screenX;
                this.panStartY = pos.screenY;
            } else if (this.isPainting && this.gameMode === 'sandbox') {
                this.applyEditorTool(pos.x, pos.y);
            }
        });

        // Mouse Up
        window.addEventListener('mouseup', () => {
            this.isPainting = false;
            this.isPanning = false;
            this.editorPaintLastX = null;
            this.editorPaintLastY = null;
        });

        // Prevent Right click context menu on canvas
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        // Zoom mouse wheel support
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = 1.1;
            if (e.deltaY < 0) {
                this.zoom = Math.min(2.5, this.zoom * zoomFactor);
            } else {
                this.zoom = Math.max(0.4, this.zoom / zoomFactor);
            }
        });
    }

    applyEditorTool(wx, wy) {
        // Double-check limits
        if (wx < 0 || wx > this.editor.worldWidth || wy < 0 || wy > this.editor.worldHeight) return;

        const tool = this.activeTool;

        // Terrain drawing uses interpolate logic to draw lines instead of disconnected dots
        if (['road', 'grass', 'sand', 'ice', 'eraser'].includes(tool)) {
            if (this.editorPaintLastX !== null && this.editorPaintLastY !== null) {
                // Lerp dots along line
                const dist = Vec2.dist(wx, wy, this.editorPaintLastX, this.editorPaintLastY);
                const steps = Math.ceil(dist / 6);
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const lx = this.editorPaintLastX + (wx - this.editorPaintLastX) * t;
                    const ly = this.editorPaintLastY + (wy - this.editorPaintLastY) * t;
                    this.editor.paintTerrain(tool, lx, ly, this.brushSize);
                }
            } else {
                this.editor.paintTerrain(tool, wx, wy, this.brushSize);
            }
            this.editorPaintLastX = wx;
            this.editorPaintLastY = wy;
        } 
        else if (tool === 'checkpoint') {
            this.editor.addCheckpoint(wx, wy, 80);
            this.ui.showToast(`Đã thêm Checkpoint #${this.editor.checkpoints.length}`);
            this.isPainting = false; // single click
        } 
        else if (tool === 'barrier') {
            // Drag line drawing for walls
            if (this.wallStartX === undefined) {
                this.wallStartX = wx;
                this.wallStartY = wy;
                this.ui.showToast('Nhấp điểm thứ hai để đặt rào chắn...');
            } else {
                this.editor.addBarrier(this.wallStartX, this.wallStartY, wx, wy);
                this.wallStartX = undefined;
                this.wallStartY = undefined;
                this.ui.showToast('Đã dựng rào chắn!');
            }
            this.isPainting = false;
        } 
        else if (tool === 'start') {
            // Drag line for Start gate
            if (this.startStartX === undefined) {
                this.startStartX = wx;
                this.startStartY = wy;
                this.ui.showToast('Nhấp điểm thứ hai để dựng vạch xuất phát...');
            } else {
                this.editor.setStartLine(this.startStartX, this.startStartY, wx, wy);
                this.startStartX = undefined;
                this.startStartY = undefined;
                this.resetPlayerCar();
                this.ui.showToast('Đã thiết lập Vạch Xuất Phát & Cửa xuất phát mới!');
            }
            this.isPainting = false;
        }
    }

    // Checkpoint & Lap tracker logic
    checkLapTracker(car) {
        if (!this.editor.startLine || this.editor.checkpoints.length === 0) return;

        // 1. Check checkpoints hitting in order
        for (let i = 0; i < this.editor.checkpoints.length; i++) {
            const cp = this.editor.checkpoints[i];
            const dist = Vec2.dist(car.x, car.y, cp.x, cp.y);
            
            if (dist < cp.r) {
                // If this is the next checkpoint they need to hit
                const expectedCP = car.currentCheckpoint + 1;
                if (cp.order === expectedCP) {
                    car.currentCheckpoint = cp.order;
                    
                    if (car.isPlayer) {
                        this.lapCheckpointsHit.add(cp.order);
                        this.ui.showToast(`Vượt checkpoint ${cp.order + 1}/${this.editor.checkpoints.length}`);
                    }
                }
            }
        }

        // 2. Check crossing start/finish line
        // Closest point on Start Line
        const closest = Vec2.closestPointOnSegment(car.x, car.y, this.editor.startLine.x1, this.editor.startLine.y1, this.editor.startLine.x2, this.editor.startLine.y2);
        const distToStart = Vec2.dist(car.x, car.y, closest.x, closest.y);
        
        const carRadius = 14;
        if (distToStart < carRadius) {
            // Crossed! Verify they hit all checkpoints before registering a lap
            const totalCPs = this.editor.checkpoints.length;
            
            if (car.currentCheckpoint === totalCPs - 1 || this.lapCheckpointsHit.size === totalCPs) {
                // LAP COMPLETED!
                car.currentCheckpoint = -1; // reset checkpoint sweep
                
                if (car.isPlayer) {
                    this.lapCheckpointsHit.clear();
                    this.completedLaps++;
                    
                    const now = performance.now();
                    const lapTime = now - this.lapStartTime;
                    this.lapStartTime = now; // restart lap clock
                    
                    // Show celebration particles at start line!
                    this.physics.particles.spawnSparks(closest.x, closest.y, 0, -1, 30);
                    
                    if (lapTime < this.bestLapTime) {
                        this.bestLapTime = lapTime;
                        this.ui.showToast(`KỶ LỤC MỚI: ${(lapTime/1000).toFixed(2)}s!`);
                    } else {
                        this.ui.showToast(`Hoàn thành vòng ${this.completedLaps}! Thời gian: ${(lapTime/1000).toFixed(2)}s`);
                    }

                    // Check race complete
                    if (this.gameMode === 'race' && this.completedLaps >= this.totalLaps) {
                        alert(`Chúc mừng! Bạn đã hoàn thành cuộc đua GP 3 vòng ở kỷ lục tốt nhất ${(this.bestLapTime/1000).toFixed(2)}s!`);
                        this.setGameMode('sandbox');
                        document.getElementById('mode-sandbox').click();
                    }
                } else {
                    // For AI cars
                    car.currentCheckpoint = -1;
                    if (this.gameMode === 'race') {
                        // If AI crosses finish line before player and completed 3 laps
                        car.lap = (car.lap || 0) + 1;
                        if (car.lap >= this.totalLaps) {
                            alert(`Cuộc đua kết thúc! Xe AI (${car.color}) đã cán đích trước tiên!`);
                            this.setGameMode('sandbox');
                            document.getElementById('mode-sandbox').click();
                        }
                    }
                }
            }
        }
    }

    // Rain dynamics update
    updateRain(dt) {
        if (!this.physics.isRaining) {
            this.rainDrops = [];
            return;
        }
        
        while (this.rainDrops.length < this.maxRainDrops) {
            this.rainDrops.push({
                x: Math.random() * this.canvas.width * 1.3 - this.canvas.width * 0.15,
                y: Math.random() * -50,
                vy: 10 + Math.random() * 8,
                vx: -3 - Math.random() * 3, // diagonal cyberpunk rain wind vector
                length: 15 + Math.random() * 15,
                opacity: 0.15 + Math.random() * 0.3
            });
        }
        
        for (let i = this.rainDrops.length - 1; i >= 0; i--) {
            const drop = this.rainDrops[i];
            drop.x += drop.vx;
            drop.y += drop.vy;
            if (drop.y > this.canvas.height || drop.x < -50 || drop.x > this.canvas.width + 50) {
                this.rainDrops.splice(i, 1);
            }
        }
    }

    // Rain canvas renderer (screen space overlay)
    drawRain() {
        if (!this.physics.isRaining || this.rainDrops.length === 0) return;
        
        this.ctx.save();
        this.ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
        this.ctx.lineWidth = 1.2;
        for (const drop of this.rainDrops) {
            this.ctx.beginPath();
            this.ctx.globalAlpha = drop.opacity;
            this.ctx.moveTo(drop.x, drop.y);
            this.ctx.lineTo(drop.x + drop.vx * 1.5, drop.y + drop.vy * 1.5);
            this.ctx.stroke();
        }
        this.ctx.restore();
    }

    // Leaderboard ranking score calculator
    getCarRankScore(car) {
        const lap = car.isPlayer ? this.completedLaps : (car.lap || 0);
        const cp = car.currentCheckpoint;
        let dist = 999999;
        
        if (this.editor.checkpoints && this.editor.checkpoints.length > 0) {
            const nextCPIdx = (cp + 1) % this.editor.checkpoints.length;
            const nextCP = this.editor.checkpoints[nextCPIdx];
            dist = Vec2.dist(car.x, car.y, nextCP.x, nextCP.y);
        }
        
        // Combine completed laps and checkpoints; subtract distance to next checkpoint
        return lap * 100000 + cp * 10000 - dist;
    }

    // Sort all vehicles dynamically based on race score
    updateLeaderboard() {
        if (!this.playerCar) return;
        
        const racers = [];
        racers.push({
            car: this.playerCar,
            name: this.playerCar.driverName,
            color: this.playerCar.color,
            isPlayer: true,
            score: this.getCarRankScore(this.playerCar)
        });
        
        for (const ai of this.aiCars) {
            racers.push({
                car: ai,
                name: ai.driverName,
                color: ai.color,
                isPlayer: false,
                score: this.getCarRankScore(ai)
            });
        }
        
        racers.sort((a, b) => b.score - a.score);
        racers.forEach((r, idx) => {
            r.rank = idx + 1;
        });
        
        this.leaderboard = racers;
    }

    get player() {
        return this.playerCar;
    }

    firePlayerWeapon() {
        if (!this.playerCar || this.playerCar.hp <= 0) return;
        const car = this.playerCar;
        if (car.ammo <= 0) {
            this.ui.showToast("HẾT ĐẠN! Nhấn R để nạp đạn.");
            return;
        }
        if (car.isReloading) {
            this.ui.showToast("Đang nạp đạn...");
            return;
        }
        car.ammo--;
        const bSpeed = 15;
        const vx = Math.cos(car.angle) * bSpeed;
        const vy = Math.sin(car.angle) * bSpeed;
        const muzzleX = car.x + Math.cos(car.angle) * 15;
        const muzzleY = car.y + Math.sin(car.angle) * 15;
        this.physics.spawnBullet(muzzleX, muzzleY, vx, vy, true);
        this.physics.spawnSoundWave(car.x, car.y, 450, false);
        window.triggerCameraShake(6);
        this.physics.particles.spawnSparks(muzzleX, muzzleY, Math.cos(car.angle), Math.sin(car.angle), 8);
    }

    attemptTerminalHack() {
        if (!this.playerCar || this.playerCar.hp <= 0) return;
        const interactDist = 50;
        for (const term of this.terminals) {
            if (term.hacked) continue;
            const dist = Vec2.dist(this.playerCar.x, this.playerCar.y, term.x, term.y);
            if (dist < interactDist) {
                if (term.type === 'laser') {
                    term.hacked = true;
                    for (const wall of this.editor.barriers) {
                        if (wall.isLaser && wall.laserId === term.targetId) wall.isDeactivated = true;
                    }
                    this.ui.showToast("HACK THÀNH CÔNG: Đã tắt lưới Laser!");
                    this.physics.particles.spawnSparks(term.x, term.y, 0, -1, 15);
                } else if (term.type === 'data') {
                    if (this.keycard && this.keycard.collected) {
                        term.hacked = true;
                        this.serverDataStolen = true;
                        this.ui.showToast("DỮ LIỆU ĐÃ BỊ CẮP: Di chuyển tới Helipad!");
                        this.physics.particles.spawnSparks(term.x, term.y, 0, -1, 30);
                    } else {
                        this.ui.showToast("TRUY CẬP BỊ TỪ CHỐI: Cần Thẻ Từ (Keycard)!");
                    }
                }
            }
        }
    }

    handleMissionSuccess() {
        if (this.missionComplete) return;
        this.missionComplete = true;
        const hx = this.helipadPos ? this.helipadPos.x : 3270;
        const hy = this.helipadPos ? this.helipadPos.y : 1200;
        this.physics.particles.spawnSparks(hx, hy, 0, -1, 50);
        this.ui.showEndGameModal(
            "CHIẾN DỊCH HOÀN THÀNH!",
            "Chúc mừng đặc vụ! Bạn đã hack thành công máy chủ CyberSec, lấy cắp toàn bộ dữ liệu mật và thoát ra ngoài trực thăng an toàn.",
            "Chơi lại Chiến dịch",
            () => {
                this.loadTrackPreset('cybersec_hq');
                this.setGameMode('stealth');
            }
        );
    }

    handleMissionFailed() {
        this.ui.showEndGameModal(
            "ĐẶC VỤ BỊ TIÊU DIỆT / BỊ BẮT!",
            "Bạn đã bị hạ gục hoặc bị lực lượng an ninh CyberSec tóm gọn. Nhiệm vụ thất bại!",
            "Thử lại ngay",
            () => {
                this.loadTrackPreset('cybersec_hq');
                this.setGameMode('stealth');
            }
        );
    }

    handleGuardEliminated(guard) {
        this.ui.showToast("Đã tiêu diệt 1 lính gác an ninh!");
        this.physics.particles.spawnSparks(guard.x, guard.y, 0, -1, 20);
    }

    // MAIN ENGINE GAME LOOP
    tick() {
        const now = performance.now();
        const dt = now - this.lastTime;
        this.lastTime = now;

        requestAnimationFrame(() => this.tick());

        if (this.isPaused) {
            this.render();
            return;
        }

        // 1. UPDATE PHYSICS & ENTITIES
        // Read surface terrain at player car coordinates
        const playerSurface = this.editor.getSurfaceAt(this.playerCar.x, this.playerCar.y);
        this.playerCar.update(this.physics, playerSurface);
        
        if (this.gameMode === 'stealth') {
            // Aggregate highest guard alert level
            let maxAlert = 0;
            for (const ai of this.aiCars) {
                if (ai.hp > 0 && ai.alertLevel !== undefined) {
                    maxAlert = Math.max(maxAlert, ai.alertLevel);
                }
            }
            this.alertLevel = maxAlert;

            // Process golden keycard pickup
            if (this.keycard && !this.keycard.collected) {
                const dist = Vec2.dist(this.playerCar.x, this.playerCar.y, this.keycard.x, this.keycard.y);
                if (dist < 30) {
                    this.keycard.collected = true;
                    this.ui.showToast("Đã nhặt Thẻ Từ (Keycard) màu vàng! Di chuyển tới Máy chủ Dữ liệu.");
                    this.physics.particles.spawnSparks(this.keycard.x, this.keycard.y, 0, -1, 20);
                }
            }

            // Process escape condition
            if (this.serverDataStolen && !this.missionComplete) {
                const hpx = this.helipadPos ? this.helipadPos.x : 3270;
                const hpy = this.helipadPos ? this.helipadPos.y : 1200;
                const dist = Vec2.dist(this.playerCar.x, this.playerCar.y, hpx, hpy);
                if (dist < 55) {
                    this.handleMissionSuccess();
                }
            }
        } else {
            this.playerCar.checkWallCollisions(this.editor.barriers, this.physics);
            // Lap checks
            this.checkLapTracker(this.playerCar);
        }

        // Update Taxi logic if in Taxi Mode
        if (this.gameMode === 'taxi') {
            this.updateTaxiMode(dt);
        }

        // Update AI Cars
        for (const ai of this.aiCars) {
            const aiSurface = this.editor.getSurfaceAt(ai.x, ai.y);
            ai.updateAI(this.editor.checkpoints, this.editor.barriers, this.physics, aiSurface);
            if (this.gameMode !== 'stealth') {
                this.checkLapTracker(ai);
            }
        }

        // Update Particle and skid Managers
        this.physics.update();

        // Update Rain System
        this.updateRain(dt);

        // Update Live Leaderboard sorting
        if (this.gameMode !== 'stealth') {
            this.updateLeaderboard();
        }

        // Update Lap Timer Clock (Time Trial & Race Modes only)
        if (this.gameMode !== 'sandbox' && this.gameMode !== 'stealth') {
            this.elapsedLapTime = now - this.lapStartTime;
            this.ui.updateTimers(this.elapsedLapTime, this.bestLapTime, Math.min(this.totalLaps, this.completedLaps + 1), this.totalLaps);
        }

        // 2. CAMERA CONTROLLER
        if (!this.isPanning) {
            // Smooth LERP camera target focus on Player Car
            this.cameraX += (this.playerCar.x - this.cameraX) * 0.08;
            this.cameraY += (this.playerCar.y - this.cameraY) * 0.08;
            
            if (this.gameMode === 'stealth') {
                // Fixed zoom in stealth: zoomed out enough to read the larger map
                const targetStealthZoom = 0.55;
                this.zoom += (targetStealthZoom - this.zoom) * 0.05;
            } else {
                // Dynamic Zoom & Nitro FOV Zoom effect
                const currentSpeedScalar = Math.hypot(this.playerCar.vx, this.playerCar.vy);
                let targetZoom = Math.max(0.65, 1.25 - (currentSpeedScalar / this.playerCar.config.maxSpeed) * 0.45);
                if (this.playerCar.nitroActive) {
                    targetZoom *= 0.85; // Expand FOV field of view under nitro boost!
                }
                this.zoom += (targetZoom - this.zoom) * 0.05;
            }
        }

        // Handle camera shake decay
        if (this.cameraShake > 0.1) {
            this.cameraShake *= 0.9; // decay
        } else {
            this.cameraShake = 0;
        }

        // 3. DRAW TO SCREEN
        this.render();

        // 4. UPDATE DOM TELEMETRY
        this.ui.updateTelemetry(this.playerCar);
    }

    render() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        this.ctx.save();

        // Apply dynamic Camera Shake
        let shakeX = 0;
        let shakeY = 0;
        if (this.cameraShake > 0) {
            shakeX = (Math.random() - 0.5) * this.cameraShake;
            shakeY = (Math.random() - 0.5) * this.cameraShake;
        }

        // Apply Viewport Camera translate/zoom transformations
        // Centered around the screen viewport
        this.ctx.translate(this.canvas.width / 2 + shakeX, this.canvas.height / 2 + shakeY);
        this.ctx.scale(this.zoom, this.zoom);
        this.ctx.translate(-this.cameraX, -this.cameraY);

        // 1. Draw cached visual track layers
        this.ctx.drawImage(this.editor.displayCanvas, 0, 0);

        // 2. Draw tire skidmarks & smoke particles
        this.physics.draw(this.ctx);

        // 3. Draw Checkpoints/Walls overlays
        this.editor.drawOverlay(this.ctx);

        // 4. Draw AI Cars
        for (const ai of this.aiCars) {
            ai.draw(this.ctx);
        }

        // 5. Draw Player Car
        this.playerCar.draw(this.ctx);

        // 5.5 Draw Navigation Arrow for Taxi Mode
        if (this.gameMode === 'taxi') {
            this.drawNavigationArrow(this.ctx);
        }

        this.ctx.restore();

        // 6. Draw dynamic screen-space rain weather overlay
        this.drawRain();
    }

    spawnTaxiPassenger() {
        const cps = this.editor.checkpoints;
        if (!cps || cps.length === 0) {
            this.ui.showToast("Cảnh báo: Bản đồ không có checkpoint! Hãy vẽ checkpoint để đón khách.");
            this.setGameMode('sandbox');
            const sandboxBtn = document.getElementById('mode-sandbox');
            if (sandboxBtn) sandboxBtn.click();
            return;
        }

        // Select a random checkpoint for pickup
        const pickupIdx = Math.floor(Math.random() * cps.length);
        const spawnCP = cps[pickupIdx];

        // Select a different checkpoint for destination
        let destIdx = Math.floor(Math.random() * cps.length);
        while (cps.length > 1 && destIdx === pickupIdx) {
            destIdx = Math.floor(Math.random() * cps.length);
        }
        const destCP = cps[destIdx];

        // Funny cyberpunk Vietnamese names
        const names = [
            "Hùng Cyber", "Vy Neon", "Sơn Glitch", "Lan Matrix", 
            "Phong Retro", "Ngọc Synth", "Minh Hacking", "Kiều Android", 
            "Khánh Pixel", "Dương Laser", "Tú Chrome", "Thảo Hologram"
        ];
        const name = names[Math.floor(Math.random() * names.length)] + " #" + Math.floor(Math.random() * 900 + 100);

        // Distance fare
        const dist = Vec2.dist(spawnCP.x, spawnCP.y, destCP.x, destCP.y);
        const fare = Math.round(dist * 0.15 + 50);

        // Time limit
        const timeLimit = Math.round(dist / 180 + 12);

        this.taxiPassenger = {
            name: name,
            spawnCP: spawnCP,
            destCP: destCP,
            x: spawnCP.x,
            y: spawnCP.y,
            destX: destCP.x,
            destY: destCP.y,
            fare: fare,
            timeLeft: timeLimit,
            timerMax: timeLimit,
            progress: 0
        };

        this.taxiState = 'searching';
        this.ui.showToast(`Khách mới: ${name} đang đợi tại Checkpoint ${pickupIdx + 1}!`);
    }

    updateTaxiMode(dt) {
        if (this.gameMode !== 'taxi') return;

        if (!this.taxiPassenger) {
            this.spawnTaxiPassenger();
            return;
        }

        const car = this.playerCar;
        const p = this.taxiPassenger;

        if (this.taxiState === 'searching' || this.taxiState === 'picking') {
            const dist = Vec2.dist(car.x, car.y, p.x, p.y);
            if (dist < 40) {
                this.taxiState = 'picking';
                const speed = Math.hypot(car.vx, car.vy);
                if (speed < 0.5) {
                    p.progress = Math.min(100, p.progress + 2);
                    if (p.progress >= 100) {
                        p.progress = 0;
                        this.taxiState = 'transporting';
                        this.ui.showToast(`Hành khách ${p.name} đã lên xe! Di chuyển nhanh!`);
                    }
                } else {
                    p.progress = Math.max(0, p.progress - 1);
                }
            } else {
                this.taxiState = 'searching';
                p.progress = 0;
            }
        } 
        else if (this.taxiState === 'transporting') {
            p.timeLeft = Math.max(0, p.timeLeft - dt / 1000);
            
            if (p.timeLeft <= 0) {
                this.ui.showToast(`Hết giờ! ${p.name} đã bỏ xe đi mất.`);
                this.taxiPassenger = null;
                return;
            }

            const dist = Vec2.dist(car.x, car.y, p.destX, p.destY);
            if (dist < 45) {
                const speed = Math.hypot(car.vx, car.vy);
                if (speed < 0.5) {
                    p.progress = Math.min(100, p.progress + 2.5);
                    if (p.progress >= 100) {
                        this.taxiScore = (this.taxiScore || 0) + p.fare;
                        this.ui.showToast(`Hoàn tất! Nhận $${p.fare} cước phí từ ${p.name}.`);
                        
                        // Spawn sparks
                        this.physics.particles.spawnSparks(p.destX, p.destY, 0, -1, 35);
                        
                        this.taxiPassenger = null;
                        this.spawnTaxiPassenger();
                    }
                } else {
                    p.progress = Math.max(0, p.progress - 1);
                }
            } else {
                p.progress = 0;
            }
        }
    }

    drawTaxiHologram(ctx) {
        if (!this.taxiPassenger) return;

        const isPickup = this.taxiState === 'searching' || this.taxiState === 'picking';
        const target = isPickup ? 
            { x: this.taxiPassenger.x, y: this.taxiPassenger.y, r: 40 } : 
            { x: this.taxiPassenger.destX, y: this.taxiPassenger.destY, r: 45 };
            
        const color = isPickup ? '#00f0ff' : '#ff007f';
        const glowColor = isPickup ? 'rgba(0, 240, 255, 0.2)' : 'rgba(255, 0, 127, 0.2)';

        const time = performance.now() * 0.003;
        const pulse = Math.sin(time * 2) * 0.1 + 0.9;
        const radius = target.r * pulse;

        ctx.save();
        
        // 3D glow volumetric tube cylinder
        const numRings = 8;
        for (let i = 0; i < numRings; i++) {
            const zOffset = i * 4;
            const ringRad = radius * (1 - i * 0.05);
            const alpha = (1 - (i / numRings)) * 0.45;
            
            ctx.beginPath();
            ctx.arc(target.x, target.y - zOffset, ringRad, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 2 - i * 0.15;
            
            ctx.shadowBlur = 10;
            ctx.shadowColor = color;
            ctx.stroke();
        }
        
        // Base ring glow
        ctx.beginPath();
        ctx.arc(target.x, target.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = glowColor;
        ctx.globalAlpha = 0.25;
        ctx.shadowBlur = 15;
        ctx.shadowColor = color;
        ctx.fill();
        
        // Rotating vertical bobbing holographic marker diamond above
        ctx.save();
        ctx.translate(target.x, target.y - 45 - Math.sin(time * 3) * 5);
        ctx.rotate(time);
        
        ctx.shadowBlur = 12;
        ctx.shadowColor = color;
        ctx.strokeStyle = color;
        ctx.fillStyle = isPickup ? 'rgba(0, 240, 255, 0.6)' : 'rgba(255, 0, 127, 0.6)';
        ctx.lineWidth = 2;
        
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        
        ctx.restore();
        ctx.restore();
    }

    drawNavigationArrow(ctx) {
        if (!this.taxiPassenger) return;

        const car = this.playerCar;
        const p = this.taxiPassenger;

        const isPickup = this.taxiState === 'searching' || this.taxiState === 'picking';
        const targetX = isPickup ? p.x : p.destX;
        const targetY = isPickup ? p.y : p.destY;

        const angle = Math.atan2(targetY - car.y, targetX - car.x);
        
        ctx.save();
        const arrowDist = 35;
        const ax = car.x + Math.cos(angle) * arrowDist;
        const ay = car.y + Math.sin(angle) * arrowDist;

        ctx.translate(ax, ay);
        ctx.rotate(angle);

        const color = isPickup ? '#00f0ff' : '#ff007f';
        ctx.fillStyle = color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.shadowBlur = 8;
        ctx.shadowColor = color;

        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -6);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
    }
}

// Instantiate engine when DOM is fully prepared
window.addEventListener('DOMContentLoaded', () => {
    window.App = new GameApp();
});
