/* ----------------------------------------------------
   VELOCE 2D RACING ENGINE - UI & TELEMETRY CONTROLLER
---------------------------------------------------- */

class EngineSound {
    constructor() {
        this.ctx = null;
        this.osc1 = null;
        this.osc2 = null;
        this.gain = null;
        this.filter = null;
        this.isPlaying = false;
    }
    
    init() {
        if (this.ctx) return;
        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            
            this.osc1 = this.ctx.createOscillator();
            this.osc1.type = 'sawtooth';
            this.osc1.frequency.setValueAtTime(30, this.ctx.currentTime);
            
            this.osc2 = this.ctx.createOscillator();
            this.osc2.type = 'triangle';
            this.osc2.frequency.setValueAtTime(45, this.ctx.currentTime);
            
            this.filter = this.ctx.createBiquadFilter();
            this.filter.type = 'lowpass';
            this.filter.frequency.setValueAtTime(140, this.ctx.currentTime);
            
            this.gain = this.ctx.createGain();
            this.gain.gain.setValueAtTime(0, this.ctx.currentTime);
            
            this.osc1.connect(this.filter);
            this.osc2.connect(this.filter);
            this.filter.connect(this.gain);
            this.gain.connect(this.ctx.destination);
            
            this.osc1.start();
            this.osc2.start();
            this.isPlaying = true;
        } catch (e) {
            console.warn("Web Audio API not supported or blocked: ", e);
        }
    }
    
    update(rpm, throttle) {
        if (!this.isPlaying || !this.ctx) return;
        
        const baseFreq = 16 + (rpm / 8500) * 115;
        this.osc1.frequency.setTargetAtTime(baseFreq, this.ctx.currentTime, 0.05);
        this.osc2.frequency.setTargetAtTime(baseFreq * 1.5, this.ctx.currentTime, 0.05);
        
        const filterCutoff = 100 + (rpm / 8500) * 350 + (throttle ? 180 : 0);
        this.filter.frequency.setTargetAtTime(filterCutoff, this.ctx.currentTime, 0.05);
        
        const volume = 0.015 + (rpm / 8500) * 0.07 + (throttle ? 0.045 : 0);
        this.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
    }
    
    stop() {
        if (this.gain && this.ctx) {
            this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        }
    }
}

class UIController {
    constructor(gameApp) {
        this.app = gameApp;

        // Cache HTML elements
        this.telSpeed = document.getElementById('tel-speed');
        this.telRpm = document.getElementById('tel-rpm');
        this.telGrip = document.getElementById('tel-grip');
        this.telLatForce = document.getElementById('tel-lat-force');
        this.telSlideSpeed = document.getElementById('tel-slide-speed');
        
        this.speedGaugeUnit = this.telSpeed.nextElementSibling;
        this.rpmGaugeUnit = this.telRpm.nextElementSibling;
        this.gripLabel = this.telGrip.previousElementSibling;
        this.latForceLabel = this.telLatForce.previousElementSibling;
        this.slideSpeedLabel = this.telSlideSpeed.previousElementSibling;
        
        this.slipBar = document.getElementById('slip-bar');
        this.slipText = document.getElementById('slip-text');
        this.gforceText = document.getElementById('gforce-text');

        this.lapTimer = document.getElementById('lap-timer');
        this.bestLapTimer = document.getElementById('best-lap-timer');
        this.overlayLaps = document.getElementById('overlay-laps');
        this.lapTrackerRow = document.getElementById('lap-tracker');
        this.bestLapRow = document.getElementById('best-lap-row');
        this.overlayModeText = document.getElementById('overlay-mode');

        // Live Leaderboard & Nitro Gauge elements
        this.leaderboardBox = document.getElementById('leaderboard-box');
        this.leaderboardList = document.getElementById('leaderboard-list');
        this.nitroPercentage = document.getElementById('nitro-percentage');
        this.nitroBarFill = document.getElementById('nitro-bar-fill');

        // Modal Elements
        this.modalWrapper = document.getElementById('modal-container');
        this.modalTitle = document.getElementById('modal-title');
        this.modalDesc = document.getElementById('modal-desc');
        this.modalTextarea = document.getElementById('modal-textarea');
        this.modalActionBtn = document.getElementById('modal-action-btn');
        this.modalCancelBtn = document.getElementById('modal-cancel-btn');
        this.modalClose = document.getElementById('modal-close');

        // Canvases
        this.speedCanvas = document.getElementById('speedometer-canvas');
        this.speedCtx = this.speedCanvas.getContext('2d');
        this.rpmCanvas = document.getElementById('rpm-canvas');
        this.rpmCtx = this.rpmCanvas.getContext('2d');
        this.gforceCanvas = document.getElementById('gforce-canvas');
        this.gforceCtx = this.gforceCanvas.getContext('2d');

        // G-Force trail history for smooth motion
        this.gForceTrail = [];

        this.engineSound = new EngineSound();

        this.setupEventListeners();
        this.initializePhysicsSliders();
    }

    setupEventListeners() {
        // Theme switching
        document.querySelectorAll('.theme-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
                const themeName = btn.getAttribute('data-theme');
                btn.classList.add('active');
                
                // Switch body class
                document.body.className = `theme-${themeName}`;
                // Inform track editor
                this.app.editor.setTheme(themeName);
                
                // Redraw visual gauges to match new theme accent colors
                this.updateGauges(0, 800, 0, 0);
            });
        });

        // Game Mode switching
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                const modeName = btn.getAttribute('data-mode');
                this.app.setGameMode(modeName);
                
                this.overlayModeText.textContent = modeName.toUpperCase();
                
                // Hide Taxi HUD
                const taxiHud = document.getElementById('taxi-hud');
                if (taxiHud) taxiHud.classList.add('hidden');
                
                // Show/hide specific widgets based on mode
                if (modeName === 'sandbox') {
                    this.lapTrackerRow.classList.add('hidden');
                    this.bestLapRow.classList.add('hidden');
                    if (this.leaderboardBox) this.leaderboardBox.classList.add('hidden');
                } else {
                    this.lapTrackerRow.classList.remove('hidden');
                    this.bestLapRow.classList.remove('hidden');
                    if (modeName === 'race' && this.leaderboardBox) {
                        this.leaderboardBox.classList.remove('hidden');
                    } else if (this.leaderboardBox) {
                        this.leaderboardBox.classList.add('hidden');
                    }
                }
            });
        });

        // Cyberpunk Rain weather control toggle
        const rainBtn = document.getElementById('btn-weather-rain');
        if (rainBtn) {
            rainBtn.addEventListener('click', () => {
                this.app.physics.isRaining = !this.app.physics.isRaining;
                if (this.app.physics.isRaining) {
                    rainBtn.classList.add('active');
                    this.showToast('Thời tiết: Cơn mưa lớn Cyberpunk đã bắt đầu!');
                } else {
                    rainBtn.classList.remove('active');
                    this.showToast('Thời tiết: Trở lại trời quang mây tạnh.');
                }
            });
        }

        // Play/Pause button
        const playBtn = document.getElementById('btn-play-pause');
        playBtn.addEventListener('click', () => {
            this.app.isPaused = !this.app.isPaused;
            if (this.app.isPaused) {
                playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
                playBtn.className = 'control-btn play-btn paused';
            } else {
                playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
                playBtn.className = 'control-btn play-btn';
            }
        });

        // Track preset change
        document.getElementById('track-presets').addEventListener('change', (e) => {
            this.app.loadTrackPreset(e.target.value);
        });

        // Left Panel: Clear Map
        document.getElementById('btn-clear-track').addEventListener('click', () => {
            if (confirm('Bạn có chắc chắn muốn xóa toàn bộ bản đồ để vẽ lại?')) {
                this.app.editor.initializeEmptyMap();
                this.app.physics.clear();
                this.app.resetPlayerCar();
            }
        });

        // Export map
        document.getElementById('btn-export-track').addEventListener('click', () => {
            if (this.modalTextarea) this.modalTextarea.style.display = '';
            if (this.modalCancelBtn) this.modalCancelBtn.style.display = '';
            const dataStr = this.app.editor.exportMapJSON();
            this.modalTitle.textContent = "Xuất Bản Đồ";
            this.modalDesc.textContent = "Sao chép mã JSON bên dưới để lưu trữ hoặc chia sẻ đường đua của bạn.";
            this.modalTextarea.value = dataStr;
            this.modalTextarea.readOnly = true;
            this.modalActionBtn.textContent = "Sao chép vào Clipboard";
            
            this.modalActionBtn.onclick = () => {
                this.modalTextarea.select();
                navigator.clipboard.writeText(dataStr);
                this.showToast('Đã sao chép mã bản đồ vào Clipboard!');
                this.modalWrapper.classList.add('hidden');
            };

            this.modalWrapper.classList.remove('hidden');
        });

        // Import map
        document.getElementById('btn-import-track').addEventListener('click', () => {
            if (this.modalTextarea) this.modalTextarea.style.display = '';
            if (this.modalCancelBtn) this.modalCancelBtn.style.display = '';
            this.modalTitle.textContent = "Nhập Bản Đồ";
            this.modalDesc.textContent = "Dán mã JSON bản đồ của bạn vào ô dưới đây để tải đường đua.";
            this.modalTextarea.value = "";
            this.modalTextarea.readOnly = false;
            this.modalTextarea.placeholder = "Dán mã bản đồ JSON tại đây...";
            this.modalActionBtn.textContent = "Tải Bản Đồ";
            
            this.modalActionBtn.onclick = () => {
                const code = this.modalTextarea.value.trim();
                if (code) {
                    const success = this.app.editor.importMapJSON(code);
                    if (success) {
                        this.showToast('Tải bản đồ thành công!');
                        this.app.physics.clear();
                        this.app.resetPlayerCar();
                        this.modalWrapper.classList.add('hidden');
                    }
                }
            };

            this.modalWrapper.classList.remove('hidden');
        });

        // Close Modal
        const closeModal = () => this.modalWrapper.classList.add('hidden');
        this.modalClose.addEventListener('click', closeModal);
        this.modalCancelBtn.addEventListener('click', closeModal);

        // Brush size slider
        const brushSlider = document.getElementById('brush-size');
        const brushLabel = document.getElementById('val-brush-size');
        brushSlider.addEventListener('input', (e) => {
            brushLabel.textContent = e.target.value;
            this.app.brushSize = parseInt(e.target.value);
        });

        // MAIN STARTUP MENU EVENT BINDINGS
        const btnRace = document.getElementById('menu-btn-race');
        if (btnRace) {
            btnRace.addEventListener('click', () => {
                document.getElementById('main-menu-overlay').classList.add('hidden');
                this.app.setGameMode('sandbox');
                this.overlayModeText.textContent = 'SANDBOX';
                
                // Highlight Sandbox button
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                const sandboxBtn = document.getElementById('mode-sandbox');
                if (sandboxBtn) sandboxBtn.classList.add('active');
                
                // Hide Taxi HUD
                const taxiHud = document.getElementById('taxi-hud');
                if (taxiHud) taxiHud.classList.add('hidden');
                
                this.showToast('Chào mừng bạn đến với Sandbox! Tự do thiết kế bản đồ.');
            });
        }

        const btnTaxi = document.getElementById('menu-btn-taxi');
        if (btnTaxi) {
            btnTaxi.addEventListener('click', () => {
                document.getElementById('main-menu-overlay').classList.add('hidden');
                this.app.setGameMode('taxi');
                this.overlayModeText.textContent = 'TAXI';
                
                // Remove header active modes
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                
                // Hide lap trackers
                this.lapTrackerRow.classList.add('hidden');
                this.bestLapRow.classList.add('hidden');
                if (this.leaderboardBox) this.leaderboardBox.classList.add('hidden');
                
                // Show Taxi HUD
                const taxiHud = document.getElementById('taxi-hud');
                if (taxiHud) taxiHud.classList.remove('hidden');
                
                this.showToast('Dịch vụ Taxi Cyberpunk bắt đầu! Đi đón khách đầu tiên.');
            });
        }

        const btnStealth = document.getElementById('menu-btn-stealth');
        if (btnStealth) {
            btnStealth.addEventListener('click', () => {
                document.getElementById('main-menu-overlay').classList.add('hidden');
                this.app.loadTrackPreset('cybersec_hq');
                this.app.setGameMode('stealth');
                this.overlayModeText.textContent = 'STEALTH';
                
                // Remove header active modes
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                
                // Hide lap trackers, best lap, and leaderboard box
                this.lapTrackerRow.classList.add('hidden');
                this.bestLapRow.classList.add('hidden');
                if (this.leaderboardBox) this.leaderboardBox.classList.add('hidden');
                
                // Hide Taxi HUD
                const taxiHud = document.getElementById('taxi-hud');
                if (taxiHud) taxiHud.classList.add('hidden');
                
                this.showToast('Chiến dịch Đột Nhập Tòa Nhà bắt đầu! Hãy lén lút hành động.');
            });
        }

        const btnBackToMenu = document.getElementById('btn-back-to-menu');
        if (btnBackToMenu) {
            btnBackToMenu.addEventListener('click', () => {
                document.getElementById('main-menu-overlay').classList.remove('hidden');
                this.app.setGameMode('menu');
                this.overlayModeText.textContent = 'MENU';
                
                if (this.engineSound) this.engineSound.stop();
                
                // Hide Taxi HUD
                const taxiHud = document.getElementById('taxi-hud');
                if (taxiHud) taxiHud.classList.add('hidden');
            });
        }
    }

    initializePhysicsSliders() {
        const bindSlider = (id, configKey, valId, multiplier = 1) => {
            const slider = document.getElementById(id);
            const label = document.getElementById(valId);
            
            slider.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                label.textContent = val;
                this.app.playerCar.config[configKey] = val * multiplier;
            });
        };

        bindSlider('cfg-engine-power', 'enginePower', 'val-engine-power');
        bindSlider('cfg-max-speed', 'maxSpeed', 'val-max-speed');
        bindSlider('cfg-weight', 'weight', 'val-weight');
        bindSlider('cfg-steer-speed', 'steerSpeed', 'val-steer-speed');
        bindSlider('cfg-drift-factor', 'driftFactor', 'val-drift-factor');
        bindSlider('cfg-brake-force', 'brakeForce', 'val-brake-force');

        // Opponents settings
        document.getElementById('cfg-ai-count').addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            document.getElementById('val-ai-count').textContent = val;
            this.app.spawnAICars(val);
        });

        document.getElementById('cfg-ai-speed').addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            document.getElementById('val-ai-speed').textContent = val;
            this.app.aiSpeedMultiplier = val;
            this.app.aiCars.forEach(ai => ai.aiSpeedMultiplier = val);
        });
    }

    // Read current theme's primary accent and secondary colors dynamically from CSS variables
    getThemeColors() {
        const style = getComputedStyle(document.body);
        return {
            accent: style.getPropertyValue('--accent').trim() || '#ff007f',
            accentGlow: style.getPropertyValue('--accent-glow').trim() || 'rgba(255, 0, 127, 0.4)',
            secondary: style.getPropertyValue('--secondary').trim() || '#00f0ff',
            secondaryGlow: style.getPropertyValue('--secondary-glow').trim() || 'rgba(0, 240, 255, 0.4)',
            textMain: style.getPropertyValue('--text-main').trim() || '#e2d9f3',
            textMuted: style.getPropertyValue('--text-muted').trim() || '#8b7ca7'
        };
    }

    // Main Draw Tick for Telemetry Widgets
        updateTelemetry(car) {
        // Start engine sound on first keyboard interaction
        if (car.controls.forward || car.controls.backward || car.controls.left || car.controls.right) {
            if (this.engineSound && !this.engineSound.ctx) {
                this.engineSound.init();
            }
        }
        
        const rpm = Math.round(car.rpm);
        if (this.engineSound && this.engineSound.isPlaying) {
            if (this.app.isPaused) {
                this.engineSound.stop();
            } else {
                this.engineSound.update(rpm, car.controls.forward);
            }
        }

        if (this.app.gameMode === 'stealth') {
            const alertPct = Math.round(this.app.alertLevel || 0);
            const dbNoise = Math.min(100, Math.max(0, car.noiseRadius * 0.18 + (car.isReloading ? 20 : 0)));
            
            // 1. Text overlays
            this.telSpeed.textContent = alertPct;
            this.telRpm.textContent = Math.round(dbNoise);
            
            if (this.speedGaugeUnit) this.speedGaugeUnit.textContent = "% B.ĐỘNG";
            if (this.rpmGaugeUnit) this.rpmGaugeUnit.textContent = "dB ỒN";
            
            if (this.gripLabel) this.gripLabel.textContent = "Trạng thái di chuyển:";
            this.telGrip.textContent = car.isSneaking ? "ẨN MÌNH (Lén lút)" : "CHẠY NHANH (Ồn ào)";
            
            if (this.latForceLabel) this.latForceLabel.textContent = "Đạn dược:";
            this.telLatForce.textContent = car.isReloading ? "Đang nạp đạn..." : `${car.ammo} / ${car.maxAmmo}`;
            
            if (this.slideSpeedLabel) this.slideSpeedLabel.textContent = "Vai trò Đặc vụ:";
            this.telSlideSpeed.textContent = "SILENT OPERATIVE";
            
            // 2. HP & Ammo onto circular Nitro bar
            if (this.nitroBarFill && this.nitroPercentage) {
                const hpPct = Math.round(car.hp);
                this.nitroBarFill.style.width = `${hpPct}%`;
                
                if (hpPct > 50) {
                    this.nitroBarFill.style.background = 'linear-gradient(90deg, #10b981 0%, #34d399 100%)';
                    this.nitroBarFill.style.boxShadow = '0 0 10px rgba(16, 185, 129, 0.4)';
                } else if (hpPct > 25) {
                    this.nitroBarFill.style.background = 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)';
                    this.nitroBarFill.style.boxShadow = '0 0 10px rgba(245, 158, 11, 0.4)';
                } else {
                    this.nitroBarFill.style.background = 'linear-gradient(90deg, #ef4444 0%, #f87171 100%)';
                    this.nitroBarFill.style.boxShadow = '0 0 10px rgba(239, 68, 68, 0.4)';
                }
                
                const nitroLabelSpan = document.querySelector('.nitro-label span');
                if (nitroLabelSpan) {
                    nitroLabelSpan.innerHTML = `<i class="fa-solid fa-heart text-red"></i> SINH LỰC & ĐẠN DƯỢC`;
                }
                this.nitroPercentage.innerHTML = `<span style="font-size:10px; opacity:0.75; margin-right:5px;">[${car.isReloading ? "Nạp đạn" : car.ammo + "/" + car.maxAmmo}]</span> ${hpPct}%`;
            }
            
            // 3. Draw high-end gauges
            this.updateGauges(alertPct, Math.round(dbNoise), car.vx, car.vy);
            return;
        }

        // Restore standard labels in non-stealth modes
        if (this.speedGaugeUnit) this.speedGaugeUnit.textContent = "km/h";
        if (this.rpmGaugeUnit) this.rpmGaugeUnit.textContent = "RPM";
        if (this.gripLabel) this.gripLabel.textContent = "Hệ số ma sát bánh xe:";
        if (this.latForceLabel) this.latForceLabel.textContent = "Lực bám ngang (Lateral Force):";
        if (this.slideSpeedLabel) this.slideSpeedLabel.textContent = "Vận tốc trượt (Slide Speed):";
        
        const nitroLabelSpan = document.querySelector('.nitro-label span');
        if (nitroLabelSpan) {
            nitroLabelSpan.innerHTML = `<i class="fa-solid fa-bolt text-cyan"></i> SYSTEM NITRO`;
        }

        const speedKmh = Math.round(Math.abs(car.speed) * 22); // Simulated multiplier for realistic display
        
        // 1. Text overlays
        this.telSpeed.textContent = speedKmh;
        this.telRpm.textContent = rpm;
        this.telGrip.textContent = car.config.surfaceGrip.toFixed(2);
        this.telLatForce.textContent = `${Math.round(car.lateralForce)} N`;
        this.telSlideSpeed.textContent = `${(car.slideSpeed * 3.6).toFixed(1)} km/h`;

        // 2. Slip Bar (Drift Angle slider)
        // Slip angle caps around 50 degrees
        const slipRatio = Math.min(1.0, car.slipAngle / 45.0);
        this.slipBar.style.width = `${slipRatio * 50}%`;
        // Directional shift: positive/negative side
        const cos = Math.cos(car.angle);
        const sin = Math.sin(car.angle);
        const headingDotSlide = -sin * car.vx + cos * car.vy; // side alignment
        if (headingDotSlide < 0) {
            this.slipBar.style.left = `calc(50% - ${slipRatio * 50}%)`;
        } else {
            this.slipBar.style.left = '50%';
        }
        this.slipText.textContent = `${car.slipAngle.toFixed(1)}°`;

        // 3. Nitro Boost Fuel Gauge HUD Meter
        if (this.nitroBarFill && this.nitroPercentage) {
            const nitroPct = Math.round(car.nitroCharge);
            this.nitroPercentage.textContent = `${nitroPct}%`;
            this.nitroBarFill.style.width = `${nitroPct}%`;
            
            if (car.nitroActive) {
                this.nitroBarFill.style.background = 'linear-gradient(90deg, #ff0055 0%, var(--accent) 100%)';
                this.nitroBarFill.style.boxShadow = '0 0 10px var(--accent-glow)';
            } else {
                this.nitroBarFill.style.background = 'linear-gradient(90deg, var(--secondary) 0%, #00bcff 100%)';
                this.nitroBarFill.style.boxShadow = '0 0 8px var(--secondary-glow)';
            }
        }

        // 4. Live Leaderboard Update in Race Mode
        if (this.app.gameMode === 'race' && this.leaderboardList) {
            if (this.leaderboardBox && this.leaderboardBox.classList.contains('hidden')) {
                this.leaderboardBox.classList.remove('hidden');
            }
            
            let listHTML = '';
            const racers = this.app.leaderboard || [];
            
            for (const r of racers) {
                const activeClass = r.isPlayer ? 'active-player' : '';
                const completedLapsVal = r.isPlayer ? this.app.completedLaps : (r.car.lap || 0);
                const lapStr = `Vòng ${completedLapsVal + 1}`;
                
                listHTML += `
                    <div class="leaderboard-row ${activeClass}">
                        <span class="rank-num">${r.rank}</span>
                        <span class="driver-name" style="color: ${r.color}">${r.name}</span>
                        <span class="lap-num">${lapStr}</span>
                    </div>
                `;
            }
            this.leaderboardList.innerHTML = listHTML;
        } else {
            if (this.leaderboardBox && !this.leaderboardBox.classList.contains('hidden')) {
                this.leaderboardBox.classList.add('hidden');
            }
        }

        // Update Taxi HUD if in Taxi Mode
        const taxiHud = document.getElementById('taxi-hud');
        if (this.app.gameMode === 'taxi' && taxiHud) {
            if (taxiHud.classList.contains('hidden')) {
                taxiHud.classList.remove('hidden');
            }
            
            const p = this.app.taxiPassenger;
            const statusEl = document.getElementById('taxi-status');
            const nameEl = document.getElementById('taxi-passenger-name');
            const distEl = document.getElementById('taxi-distance');
            const fareEl = document.getElementById('taxi-fare');
            const timerFill = document.getElementById('taxi-timer-fill');
            const timeText = document.getElementById('taxi-time-text');
            
            fareEl.textContent = `$${this.app.taxiScore || 0}`;
            
            if (p) {
                nameEl.textContent = p.name;
                
                let targetX, targetY;
                if (this.app.taxiState === 'searching' || this.app.taxiState === 'picking') {
                    targetX = p.x;
                    targetY = p.y;
                    statusEl.textContent = this.app.taxiState === 'picking' ? "ĐANG ĐÓN KHÁCH..." : "ĐANG TÌM KHÁCH...";
                    statusEl.style.color = '#00f0ff';
                    
                    timerFill.style.width = `${p.progress}%`;
                    timerFill.style.background = 'linear-gradient(90deg, #00bcff 0%, #00f0ff 100%)';
                    timerFill.style.boxShadow = '0 0 6px rgba(0, 240, 255, 0.45)';
                    timeText.textContent = this.app.taxiState === 'picking' ? `Đón: ${p.progress}%` : '--s';
                } else {
                    targetX = p.destX;
                    targetY = p.destY;
                    statusEl.textContent = "ĐANG CHỞ KHÁCH...";
                    statusEl.style.color = '#ff007f';
                    
                    const timePct = (p.timeLeft / p.timerMax) * 100;
                    timerFill.style.width = `${timePct}%`;
                    timerFill.style.background = 'linear-gradient(90deg, #ff0055 0%, #ff007f 100%)';
                    timerFill.style.boxShadow = '0 0 6px rgba(255, 0, 127, 0.45)';
                    timeText.textContent = `${Math.ceil(p.timeLeft)}s`;
                    
                    // If dropping off is active (speed < 0.5 inside dest zone)
                    const speed = Math.hypot(car.vx, car.vy);
                    const distToDest = Vec2.dist(car.x, car.y, targetX, targetY);
                    if (distToDest < 45 && speed < 0.5) {
                        statusEl.textContent = "ĐANG TRẢ KHÁCH...";
                        timerFill.style.width = `${p.progress}%`;
                        timeText.textContent = `Trả: ${p.progress}%`;
                    }
                }
                
                const dist = Vec2.dist(car.x, car.y, targetX, targetY);
                distEl.textContent = `${Math.round(dist)} m`;
            } else {
                nameEl.textContent = "Đang tìm khách...";
                statusEl.textContent = "TRỐNG";
                statusEl.style.color = '#ffb703';
                distEl.textContent = "-- m";
                timerFill.style.width = "0%";
                timeText.textContent = "--s";
            }
        } else if (taxiHud) {
            taxiHud.classList.add('hidden');
        }

        // 5. Draw high-end gauges
        this.updateGauges(speedKmh, rpm, car.vx, car.vy);
    }

    updateGauges(speedKmh, rpm, vx, vy) {
        const colors = this.getThemeColors();

        // SPEEDOMETER CANVAS DRAWING
        const sCtx = this.speedCtx;
        const sW = this.speedCanvas.width;
        const sH = this.speedCanvas.height;
        sCtx.clearRect(0, 0, sW, sH);

        const cx = sW / 2;
        const cy = sH / 2;
        const radius = cx - 12;

        // Base Arc Background
        sCtx.save();
        sCtx.beginPath();
        sCtx.arc(cx, cy, radius, Math.PI * 0.8, Math.PI * 2.2);
        sCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        sCtx.lineWidth = 6;
        sCtx.lineCap = 'round';
        sCtx.stroke();
        sCtx.restore();

        // Dynamic Speed Fill Arc
        sCtx.save();
        const maxSpeedVal = 220; // 220 kmh speedometer max
        const speedPercent = Math.min(1.0, speedKmh / maxSpeedVal);
        const endAngle = Math.PI * 0.8 + (Math.PI * 1.4) * speedPercent;
        
        sCtx.beginPath();
        sCtx.arc(cx, cy, radius, Math.PI * 0.8, endAngle);
        
        // Gradient stroke
        const grad = sCtx.createSweepGradient ? sCtx.createSweepGradient(cx, cy, 0, 360) : null; 
        sCtx.strokeStyle = colors.accent;
        sCtx.shadowBlur = 10;
        sCtx.shadowColor = colors.accentGlow;
        sCtx.lineWidth = 6;
        sCtx.lineCap = 'round';
        sCtx.stroke();
        sCtx.restore();

        // Tick marks
        sCtx.save();
        sCtx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        sCtx.lineWidth = 1.5;
        for (let i = 0; i <= 10; i++) {
            const angle = Math.PI * 0.8 + (Math.PI * 1.4) * (i / 10);
            const startR = radius - 4;
            const endR = radius + 2;
            sCtx.beginPath();
            sCtx.moveTo(cx + startR * Math.cos(angle), cy + startR * Math.sin(angle));
            sCtx.lineTo(cx + endR * Math.cos(angle), cy + endR * Math.sin(angle));
            sCtx.stroke();
        }
        sCtx.restore();


        // RPM CANVAS DRAWING
        const rCtx = this.rpmCtx;
        rCtx.clearRect(0, 0, sW, sH);

        // Base Arc
        rCtx.save();
        rCtx.beginPath();
        rCtx.arc(cx, cy, radius, Math.PI * 0.8, Math.PI * 2.2);
        rCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        rCtx.lineWidth = 6;
        rCtx.lineCap = 'round';
        rCtx.stroke();
        rCtx.restore();

        // Dynamic RPM Arc
        rCtx.save();
        const maxRpmVal = 9000;
        const rpmPercent = Math.min(1.0, rpm / maxRpmVal);
        const rpmEndAngle = Math.PI * 0.8 + (Math.PI * 1.4) * rpmPercent;
        
        rCtx.beginPath();
        rCtx.arc(cx, cy, radius, Math.PI * 0.8, rpmEndAngle);
        
        // Dynamic color for RPM (redline orange/red at 7500+ rpm)
        rCtx.strokeStyle = rpm > 7500 ? '#ff3300' : colors.secondary;
        rCtx.shadowBlur = 10;
        rCtx.shadowColor = rpm > 7500 ? 'rgba(255, 51, 0, 0.4)' : colors.secondaryGlow;
        rCtx.lineWidth = 6;
        rCtx.lineCap = 'round';
        rCtx.stroke();
        rCtx.restore();

        // Ticks with Redline highlight
        rCtx.save();
        rCtx.lineWidth = 1.5;
        for (let i = 0; i <= 9; i++) {
            const angle = Math.PI * 0.8 + (Math.PI * 1.4) * (i / 9);
            const startR = radius - 4;
            const endR = radius + 2;
            rCtx.strokeStyle = i >= 7 ? '#ff3300' : 'rgba(255, 255, 255, 0.15)'; // redline ticks
            rCtx.beginPath();
            rCtx.moveTo(cx + startR * Math.cos(angle), cy + startR * Math.sin(angle));
            rCtx.lineTo(cx + endR * Math.cos(angle), cy + endR * Math.sin(angle));
            rCtx.stroke();
        }
        rCtx.restore();


        // G-FORCE BUBBLE DRAWING OR RADAR SYSTEM FOR STEALTH
        const gCtx = this.gforceCtx;
        const gW = this.gforceCanvas.width;
        const gH = this.gforceCanvas.height;
        gCtx.clearRect(0, 0, gW, gH);

        const gcx = gW / 2;
        const gcy = gH / 2;
        const gRadius = gcx - 6;

        if (this.app.gameMode === 'stealth') {
            // Determine alert state, colors and labels
            let radarColor = 'rgba(16, 185, 129, 0.8)';
            let radarColorGlow = 'rgba(16, 185, 129, 0.2)';
            let alertStateText = "ẨN MÌNH";
            let stateTextColor = '#10b981';

            if (this.app.alertLevel > 50) {
                radarColor = 'rgba(239, 68, 68, 0.8)';
                radarColorGlow = 'rgba(239, 68, 68, 0.2)';
                alertStateText = "ĐÁNH NHAU";
                stateTextColor = '#ef4444';
            } else if (this.app.alertLevel > 0) {
                radarColor = 'rgba(245, 158, 11, 0.8)';
                radarColorGlow = 'rgba(245, 158, 11, 0.2)';
                alertStateText = "DÒ TÌM";
                stateTextColor = '#f59e0b';
            }

            // Draw outer radar boundaries
            gCtx.strokeStyle = radarColorGlow;
            gCtx.lineWidth = 1.5;
            gCtx.beginPath();
            gCtx.arc(gcx, gcy, gRadius * 0.6, 0, Math.PI * 2);
            gCtx.stroke();

            gCtx.beginPath();
            gCtx.arc(gcx, gcy, gRadius, 0, Math.PI * 2);
            gCtx.stroke();

            // Draw crosshairs
            gCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            gCtx.beginPath();
            gCtx.moveTo(gcx, 0); gCtx.lineTo(gcx, gH);
            gCtx.moveTo(0, gcy); gCtx.lineTo(gW, gcy);
            gCtx.stroke();

            // Sweep animation
            const sweepTime = performance.now() * 0.003;
            const sweepAngle = sweepTime % (Math.PI * 2);
            const sweepWidth = 0.4;

            gCtx.save();
            gCtx.fillStyle = radarColorGlow;
            gCtx.beginPath();
            gCtx.moveTo(gcx, gcy);
            gCtx.arc(gcx, gcy, gRadius, sweepAngle, sweepAngle + sweepWidth);
            gCtx.closePath();
            gCtx.fill();
            gCtx.restore();

            // Player operative blip
            gCtx.save();
            gCtx.fillStyle = '#10b981';
            gCtx.shadowBlur = 6;
            gCtx.shadowColor = '#10b981';
            gCtx.beginPath();
            gCtx.arc(gcx, gcy, 4, 0, Math.PI * 2);
            gCtx.fill();
            gCtx.restore();

            // Render guard blips within a 400px radius
            const pCar = this.app.playerCar;
            if (pCar) {
                for (const guard of this.app.aiCars) {
                    if (guard.hp <= 0) continue;
                    
                    const dx = guard.x - pCar.x;
                    const dy = guard.y - pCar.y;
                    const dist = Math.hypot(dx, dy);
                    
                    if (dist < 400) {
                        const ratio = dist / 400;
                        const angle = Math.atan2(dy, dx);
                        
                        const blipX = gcx + Math.cos(angle) * ratio * gRadius;
                        const blipY = gcy + Math.sin(angle) * ratio * gRadius;
                        
                        let blipColor = '#ff5500';
                        if (guard.alertLevel > 50) {
                            blipColor = '#ff0000';
                        } else if (guard.alertLevel > 0) {
                            blipColor = '#ffbb00';
                        }
                        
                        gCtx.save();
                        gCtx.fillStyle = blipColor;
                        gCtx.shadowBlur = 6;
                        gCtx.shadowColor = blipColor;
                        gCtx.beginPath();
                        gCtx.arc(blipX, blipY, 3.5, 0, Math.PI * 2);
                        gCtx.fill();
                        gCtx.restore();
                    }
                }
            }

            this.gforceText.textContent = alertStateText;
            this.gforceText.style.color = stateTextColor;
            this.gforceText.style.textShadow = `0 0 8px ${stateTextColor}`;
        } else {
            // Restore standard text style
            this.gforceText.style.color = "";
            this.gforceText.style.textShadow = "";

            // Draw crosshairs & outer boundaries
            gCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            gCtx.lineWidth = 1;
            gCtx.beginPath();
            // Inner circle (1G)
            gCtx.arc(gcx, gcy, gRadius * 0.5, 0, Math.PI * 2);
            // Outer circle (2G)
            gCtx.arc(gcx, gcy, gRadius, 0, Math.PI * 2);
            gCtx.stroke();

            gCtx.beginPath();
            gCtx.moveTo(gcx, 0); gCtx.lineTo(gcx, gH);
            gCtx.moveTo(0, gcy); gCtx.lineTo(gW, gcy);
            gCtx.stroke();

            // Read dynamic forces from player car safely
            const car = this.app.playerCar;
            const carAngle = car ? car.angle : 0;
            const carGForce = car ? car.gForce : 0;

            // Project G force vector onto local car axes
            const latG = (vx * -Math.sin(carAngle) + vy * Math.cos(carAngle)) * 0.25;
            const longG = (vx * Math.cos(carAngle) + vy * Math.sin(carAngle)) * 0.25;

            // Apply a multiplier to visualize nicely within the coordinate bubble
            // Cap visual Gs at 2.0G
            const maxG = 2.0;
            const bubbleX = gcx + (latG / maxG) * gRadius;
            const bubbleY = gcy - (longG / maxG) * gRadius; // minus since Y goes down

            // Store G trail for smooth particle blur
            this.gForceTrail.push({ x: bubbleX, y: bubbleY });
            if (this.gForceTrail.length > 5) this.gForceTrail.shift();

            // Draw trail segments fading out
            for (let i = 0; i < this.gForceTrail.length; i++) {
                const dot = this.gForceTrail[i];
                const opacity = (i + 1) / this.gForceTrail.length;
                gCtx.fillStyle = colors.accent;
                gCtx.globalAlpha = opacity * 0.35;
                gCtx.beginPath();
                gCtx.arc(dot.x, dot.y, 3 + i * 0.5, 0, Math.PI * 2);
                gCtx.fill();
            }
            gCtx.globalAlpha = 1.0;

            // Main Bubble Dot
            gCtx.fillStyle = '#ffffff';
            gCtx.shadowBlur = 8;
            gCtx.shadowColor = colors.accent;
            gCtx.beginPath();
            gCtx.arc(bubbleX, bubbleY, 4.5, 0, Math.PI * 2);
            gCtx.fill();

            this.gforceText.textContent = `${carGForce.toFixed(2)} G`;
        }
    }

    // Display custom lap timers
    updateTimers(elapsedMs, bestLapMs, currentLap, totalLaps) {
        const formatTime = (ms) => {
            if (ms === Infinity || isNaN(ms)) return '--:--.--';
            const totalSec = Math.floor(ms / 1000);
            const minutes = Math.floor(totalSec / 60);
            const seconds = totalSec % 60;
            const centiseconds = Math.floor((ms % 1000) / 10);
            
            const minStr = String(minutes).padStart(2, '0');
            const secStr = String(seconds).padStart(2, '0');
            const cenStr = String(centiseconds).padStart(2, '0');
            return `${minStr}:${secStr}.${cenStr}`;
        };

        this.lapTimer.textContent = formatTime(elapsedMs);
        if (bestLapMs !== Infinity) {
            this.bestLapTimer.textContent = formatTime(bestLapMs);
        }
        this.overlayLaps.textContent = `${currentLap} / ${totalLaps}`;
    }

    // Display beautiful glassmorphic toasts
    showToast(message) {
        const toast = document.getElementById('game-toast');
        toast.textContent = message;
        toast.classList.add('show');
        
        // Remove after 2.5s
        clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
        }, 2500);
    }
    showEndGameModal(title, desc, actionText, actionCallback) {
        this.modalTitle.textContent = title;
        this.modalDesc.textContent = desc;
        
        // Hide the textarea for end-game modal
        if (this.modalTextarea) {
            this.modalTextarea.style.display = 'none';
        }
        
        // Setup action button
        this.modalActionBtn.textContent = actionText;
        this.modalActionBtn.onclick = () => {
            this.modalWrapper.classList.add('hidden');
            if (this.modalTextarea) this.modalTextarea.style.display = ''; // restore
            if (this.modalCancelBtn) this.modalCancelBtn.style.display = ''; // restore
            actionCallback();
        };

        // Hide cancel button
        if (this.modalCancelBtn) {
            this.modalCancelBtn.style.display = 'none';
        }
        
        // Allow close button to just hide modal
        this.modalClose.onclick = () => {
            this.modalWrapper.classList.add('hidden');
            if (this.modalTextarea) this.modalTextarea.style.display = ''; // restore
            if (this.modalCancelBtn) this.modalCancelBtn.style.display = ''; // restore
        };

        this.modalWrapper.classList.remove('hidden');
    }
}

window.UIController = UIController;
