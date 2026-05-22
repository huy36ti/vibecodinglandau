/* ----------------------------------------------------
   VELOCE 2D RACING ENGINE - PHYSICS & PARTICLE SYSTEM
---------------------------------------------------- */

// Helper: Vector Math 2D
const Vec2 = {
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    dot: (x1, y1, x2, y2) => x1 * x2 + y1 * y2,
    normalize: (x, y) => {
        const len = Math.hypot(x, y);
        return len === 0 ? { x: 0, y: 0 } : { x: x / len, y: y / len };
    },
    // Closest point on line segment AB to point P
    closestPointOnSegment: (px, py, ax, ay, bx, by) => {
        const abX = bx - ax;
        const abY = by - ay;
        const apX = px - ax;
        const apY = py - ay;
        let t = (apX * abX + apY * abY) / (abX * abX + abY * abY);
        t = Math.max(0, Math.min(1, t)); // Clamp to segment
        return { x: ax + t * abX, y: ay + t * abY, t: t };
    }
};

// ====================================================
// SYSTEM: PARTICLE SYSTEM
// ====================================================

class Particle {
    constructor(x, y, vx, vy, color, size, maxLife, type = 'smoke') {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.size = size;
        this.life = maxLife;
        this.maxLife = maxLife;
        this.type = type; // 'smoke', 'spark', 'exhaust'
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        
        // Friction/drag on particles
        this.vx *= 0.96;
        this.vy *= 0.96;
        
        this.life--;
    }

    draw(ctx) {
        ctx.save();
        const alpha = this.life / this.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.color;
        
        if (this.type === 'spark') {
            ctx.shadowBlur = 10;
            ctx.shadowColor = this.color;
            // Draw spark lines
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(this.x - this.vx * 1.5, this.y - this.vy * 1.5);
            ctx.lineWidth = this.size;
            ctx.strokeStyle = this.color;
            ctx.stroke();
        } else {
            // Draw smoke/exhaust circles
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size * (1 + (1 - alpha) * 1.5), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

class ParticleSystem {
    constructor() {
        this.particles = [];
    }

    spawn(x, y, vx, vy, color, size, maxLife, type) {
        if (this.particles.length > 300) return; // Limit particles for performance
        this.particles.push(new Particle(x, y, vx, vy, color, size, maxLife, type));
    }

    spawnSparks(x, y, normalX, normalY, count = 8) {
        const colors = ['#ffcc00', '#ff6600', '#ff3300', '#ffffff'];
        for (let i = 0; i < count; i++) {
            const angle = Math.atan2(normalY, normalX) + (Math.random() - 0.5) * 1.5;
            const speed = 2 + Math.random() * 4;
            const vx = Math.cos(angle) * speed + (Math.random() - 0.5) * 2;
            const vy = Math.sin(angle) * speed + (Math.random() - 0.5) * 2;
            const color = colors[Math.floor(Math.random() * colors.length)];
            this.spawn(x, y, vx, vy, color, 1.5 + Math.random() * 1.5, 15 + Math.random() * 15, 'spark');
        }
    }

    spawnSmoke(x, y, amount = 1, surfaceType = 'road') {
        let color = 'rgba(200, 200, 200, 0.4)'; // Default white/grey tire smoke
        if (surfaceType === 'grass') color = 'rgba(74, 117, 44, 0.4)';
        if (surfaceType === 'sand') color = 'rgba(218, 172, 94, 0.4)';
        
        for (let i = 0; i < amount; i++) {
            const vx = (Math.random() - 0.5) * 0.8;
            const vy = (Math.random() - 0.5) * 0.8;
            const life = 20 + Math.random() * 20;
            const size = 3 + Math.random() * 5;
            this.spawn(x, y, vx, vy, color, size, life, 'smoke');
        }
    }

    spawnExhaust(x, y, carAngle) {
        // Back fire / normal exhaust smoke
        const backAngle = carAngle + Math.PI + (Math.random() - 0.5) * 0.2;
        const speed = 1 + Math.random() * 1.5;
        const vx = Math.cos(backAngle) * speed;
        const vy = Math.sin(backAngle) * speed;
        this.spawn(x, y, vx, vy, 'rgba(100, 100, 100, 0.25)', 2, 10 + Math.random() * 10, 'exhaust');
    }

    update() {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            this.particles[i].update();
            if (this.particles[i].life <= 0) {
                this.particles.splice(i, 1);
            }
        }
    }

    draw(ctx) {
        for (const p of this.particles) {
            p.draw(ctx);
        }
    }
}

// ====================================================
// SYSTEM: TIRE TRACKS (SKID MARKS)
// ====================================================

class SkidMarkSegment {
    constructor(x1, y1, x2, y2, opacity, width) {
        this.x1 = x1;
        this.y1 = y1;
        this.x2 = x2;
        this.y2 = y2;
        this.opacity = opacity;
        this.width = width;
        this.life = 120; // Last for 120 frames before fading completely
        this.maxLife = 120;
    }
}

class TireTrackManager {
    constructor() {
        this.skidmarks = [];
        this.maxSkids = 800; // Limit memory
    }

    addSegment(x1, y1, x2, y2, intensity, width = 3) {
        if (this.skidmarks.length > this.maxSkids) {
            this.skidmarks.shift(); // Remove oldest
        }
        this.skidmarks.push(new SkidMarkSegment(x1, y1, x2, y2, intensity, width));
    }

    update() {
        for (let i = this.skidmarks.length - 1; i >= 0; i--) {
            this.skidmarks[i].life--;
            if (this.skidmarks[i].life <= 0) {
                this.skidmarks.splice(i, 1);
            }
        }
    }

    draw(ctx) {
        ctx.save();
        for (const s of this.skidmarks) {
            const alpha = (s.life / s.maxLife) * s.opacity * 0.45;
            ctx.strokeStyle = `rgba(0, 0, 0, ${alpha})`;
            ctx.lineWidth = s.width;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.stroke();
        }
        ctx.restore();
    }

    clear() {
        this.skidmarks = [];
    }
}

// ====================================================
// SYSTEM: CAR DYNAMICS CLASS
// ====================================================

class Car {
    constructor(x, y, angle = 0, isPlayer = false, color = '#ff007f') {
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.angle = angle; // heading direction in radians
        this.angularVelocity = 0;
        this.color = color;
        this.isPlayer = isPlayer;

        // Visual properties
        this.width = 16;
        this.height = 30;
        this.isTaxi = false;
        
        // Physics Configurations (will be synced with UI sliders)
        this.config = {
            enginePower: 0.18,
            maxSpeed: 8.0,
            weight: 1.0,           // inertia multiplier
            steerSpeed: 0.04,
            driftFactor: 0.96,     // lateral slide coefficient (0.90 = grip, 0.98 = drift)
            brakeForce: 0.95,
            airResistance: 0.99,   // rolling drag
            surfaceGrip: 1.0       // friction modifier depending on terrain
        };

        // Live Telemetry states
        this.speed = 0;             // scalar forward speed
        this.slipAngle = 0;         // angle of sliding in degrees
        this.rpm = 800;             // simulated engine RPM
        this.gForce = 0;            // dynamic lateral Gs
        this.slideSpeed = 0;        // lateral sliding velocity in m/s
        this.lateralForce = 0;      // sliding friction force in Newtons
        
        // Input Controls
        this.controls = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            handbrake: false,
            nitro: false // Nitro control
        };

        // Tire track history (storing previous wheel positions to draw lines)
        this.prevWheelPositions = null;
        
        // Timer/Checkpoints tracker
        this.currentCheckpoint = -1;
        this.lap = 0;
        
        // Crash state
        this.crashCooldown = 0;

        // Nitro Boost and Lighting Systems
        this.nitroCharge = 100;      // Nitro charge from 0 to 100
        this.nitroActive = false;
        this.ghostPositions = [];   // ghost trails for speed visual blur
        
        // Dynamic Driver Identity
        if (isPlayer) {
            this.driverName = "Bạn (Drifter)";
        } else {
            const aiNames = ["Tundra Boss", "Desert Viper", "Cyber Phantom", "Neon Spark", "Asphalt Viper"];
            this.driverName = aiNames[Math.floor(Math.random() * aiNames.length)] + " #" + Math.floor(Math.random() * 90 + 10);
        }

        // Stealth operative properties
        this.hp = 100;
        this.maxHp = 100;
        this.ammo = 12;
        this.maxAmmo = 12;
        this.isReloading = false;
        this.reloadTimer = 0;
        this.noiseRadius = 0;
        this.isSneaking = false;
        this.alertState = 'PATROL'; // PATROL, SUSPICIOUS, COMBAT
    }

    update(physicsManager, surfaceType = 'road') {
        if (window.App && window.App.gameMode === 'stealth') {
            this.updateStealth(physicsManager);
            return;
        }

        // Apply surface characteristics
        this.applySurfaceType(surfaceType);

        // Wet track penalty under rain weather
        if (physicsManager && physicsManager.isRaining) {
            this.config.surfaceGrip *= 0.65; // reduce tire grip by 35%
        }

        // Auto-trigger Nitro for AI on straight paths
        if (!this.isPlayer) {
            const isStraight = Math.abs(this.speed) > 3.0 && Math.abs(this.angularVelocity) < 0.005;
            if (isStraight && this.nitroCharge > 30 && Math.random() < 0.015) {
                this.controls.nitro = true;
            } else if (this.nitroCharge < 10 || !isStraight) {
                this.controls.nitro = false;
            }
        }

        // Resolve Nitro Boost dynamics
        let actualEnginePower = this.config.enginePower * this.config.surfaceGrip;
        let actualMaxSpeed = this.config.maxSpeed * (0.3 + 0.7 * this.config.surfaceGrip);

        if (this.controls.nitro && this.nitroCharge > 2 && Math.abs(this.speed) > 0.5) {
            this.nitroActive = true;
            this.nitroCharge = Math.max(0, this.nitroCharge - 0.75); // consume Nitro gas tank
            actualEnginePower *= 1.8;   // 80% more acceleration power!
            actualMaxSpeed *= 1.35;     // 35% higher top speed boundary!
        } else {
            this.nitroActive = false;
            this.nitroCharge = Math.min(100, this.nitroCharge + 0.12); // slow automatic tank recharge
        }

        // Core dynamic properties
        const weightMult = this.config.weight;

        // 1. Steering & Heading
        let currentSteer = 0;
        if (this.controls.left) currentSteer -= this.config.steerSpeed;
        if (this.controls.right) currentSteer += this.config.steerSpeed;

        // Harder to steer at extremely high or low speed
        const speedRatio = Math.min(Math.abs(this.speed) / 2.0, 1.0);
        const speedDamper = Math.max(0.4, 1.0 - (Math.abs(this.speed) / actualMaxSpeed) * 0.35);
        this.angularVelocity = currentSteer * speedRatio * speedDamper;
        this.angle += this.angularVelocity;

        // 2. Resolve Speed vectors (Forward and Lateral)
        const forwardX = Math.cos(this.angle);
        const forwardY = Math.sin(this.angle);
        const lateralX = -Math.sin(this.angle);
        const lateralY = Math.cos(this.angle);

        // Project velocity onto Forward and Lateral directions
        let forwardSpeed = this.vx * forwardX + this.vy * forwardY;
        let lateralSpeed = this.vx * lateralX + this.vy * lateralY;

        // 3. Engine acceleration / deceleration
        if (this.controls.forward) {
            forwardSpeed += actualEnginePower / weightMult;
        } else if (this.controls.backward) {
            forwardSpeed -= (actualEnginePower * 0.6) / weightMult; // slower in reverse
        }

        // Apply Natural air resistance/engine drag
        forwardSpeed *= this.config.airResistance;

        // Hard clamping to Max speed (engine governor)
        if (forwardSpeed > actualMaxSpeed) forwardSpeed = actualMaxSpeed;
        if (forwardSpeed < -actualMaxSpeed * 0.5) forwardSpeed = -actualMaxSpeed * 0.5;

        // 4. Slide/Drift Mechanics (Lateral friction)
        // Handbrake: dramatically reduces tire grip (increases slide coefficient)
        let grip = this.config.driftFactor; // e.g. 0.96
        
        if (this.controls.handbrake) {
            grip = this.config.brakeForce; // e.g. 0.98 (slides further/easier)
            forwardSpeed *= 0.97; // slow down forward wheel speed
        }

        // Apply surface drift: ice makes grip super high (meaning decays lateral speed very slowly = slippery)
        if (surfaceType === 'ice') {
            grip = 0.995; // virtually zero friction
        } else if (surfaceType === 'sand') {
            grip = 0.90;  // sand bogs down the lateral slide quickly
            forwardSpeed *= 0.97; // extra rolling drag
        } else if (surfaceType === 'grass') {
            grip = 0.975; // grassy drift
            forwardSpeed *= 0.985;
        }

        // Lateral speed is decay-based (simulating tyre rubber scrubbing friction)
        const prevLateralSpeed = lateralSpeed;
        lateralSpeed *= grip;

        // Telemetry computations
        this.slideSpeed = Math.abs(lateralSpeed);
        this.lateralForce = Math.abs(prevLateralSpeed - lateralSpeed) * weightMult * 100;

        // 5. Reconstruct 2D Velocity Vector
        this.vx = forwardX * forwardSpeed + lateralX * lateralSpeed;
        this.vy = forwardY * forwardSpeed + lateralY * lateralSpeed;

        // 6. Update coordinates
        this.x += this.vx;
        this.y += this.vy;
        this.speed = forwardSpeed;

        // 7. Calculate Slip Angle & G-Force
        const actualVelocityAngle = Math.atan2(this.vy, this.vx);
        let diffAngle = actualVelocityAngle - this.angle;
        // Normalize angle to [-PI, PI]
        while (diffAngle < -Math.PI) diffAngle += Math.PI * 2;
        while (diffAngle > Math.PI) diffAngle -= Math.PI * 2;
        
        this.slipAngle = Math.abs(this.vx) + Math.abs(this.vy) > 0.5 ? Math.abs(diffAngle * (180 / Math.PI)) : 0;
        
        // Sim G-force = speed * turnRate + forwardAcc
        const lateralG = (forwardSpeed * this.angularVelocity) * 1.5;
        const forwardG = (this.controls.forward ? actualEnginePower : 0) - (this.controls.handbrake ? 0.2 : 0);
        this.gForce = Math.min(2.5, Math.hypot(lateralG, forwardG));

        // 8. Simulated Engine RPM
        const idleRPM = 800;
        const redlineRPM = 8500;
        if (this.controls.forward) {
            const speedRatio = Math.abs(forwardSpeed) / actualMaxSpeed;
            // Simulated gears
            const gearCount = 5;
            const gearInterval = 1 / gearCount;
            const currentGearIdx = Math.floor(speedRatio / gearInterval);
            const gearSpeedRatio = (speedRatio % gearInterval) / gearInterval;
            
            this.rpm = idleRPM + (redlineRPM - idleRPM - 1500) * gearSpeedRatio + (Math.random() - 0.5) * 100;
            if (this.rpm > redlineRPM) this.rpm = redlineRPM - (Math.random() * 200);
        } else {
            this.rpm += (idleRPM - this.rpm) * 0.1;
        }

        // 9. Particle Spawning & Tire tracks
        this.handleVisualEffects(physicsManager, surfaceType, lateralSpeed, forwardSpeed);

        // 10. Record ghostPositions for speed blur / Nitro trail
        if (this.nitroActive || Math.abs(this.speed) > 6.0) {
            this.ghostPositions.push({ x: this.x, y: this.y, angle: this.angle });
            if (this.ghostPositions.length > 5) this.ghostPositions.shift();
        } else {
            if (this.ghostPositions.length > 0) this.ghostPositions.shift();
        }

        if (this.crashCooldown > 0) this.crashCooldown--;
    }

    applySurfaceType(surfaceType) {
        switch(surfaceType) {
            case 'grass':
                this.config.surfaceGrip = 0.55;
                break;
            case 'sand':
                this.config.surfaceGrip = 0.40;
                break;
            case 'ice':
                this.config.surfaceGrip = 0.15;
                break;
            case 'road':
            default:
                this.config.surfaceGrip = 1.0;
                break;
        }
    }

    handleVisualEffects(physicsManager, surfaceType, lateralSpeed, forwardSpeed) {
        // Calculate Wheel Positions (Relative to car pivot center)
        const halfW = this.width / 2;
        const halfH = this.height / 2;

        // Front wheels: x_f, Rear wheels: x_r
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);

        // Rear Left (RL) & Rear Right (RR)
        const rlX = this.x - halfH * cos - halfW * sin;
        const rlY = this.y - halfH * sin + halfW * cos;
        const rrX = this.x - halfH * cos + halfW * sin;
        const rrY = this.y - halfH * sin - halfW * cos;

        // Front Left (FL) & Front Right (FR)
        const flX = this.x + halfH * cos - halfW * sin;
        const flY = this.y + halfH * sin + halfW * cos;
        const frX = this.x + halfH * cos + halfW * sin;
        const frY = this.y + halfH * sin - halfW * cos;

        const currentWheelPositions = { rl: {x: rlX, y: rlY}, rr: {x: rrX, y: rrY}, fl: {x: flX, y: flY}, fr: {x: frX, y: frY} };

        // Determine if tires are slipping
        const isSlipping = Math.abs(lateralSpeed) > 1.3 || (this.controls.handbrake && Math.abs(forwardSpeed) > 1.0) || surfaceType === 'sand' || surfaceType === 'grass';
        const slideIntensity = Math.min(1.0, Math.abs(lateralSpeed) / 4.0 + (this.controls.handbrake ? 0.5 : 0));

        if (isSlipping && this.prevWheelPositions) {
            // Add skid mark segments for rear wheels
            if (surfaceType === 'road') {
                physicsManager.skids.addSegment(
                    this.prevWheelPositions.rl.x, this.prevWheelPositions.rl.y, 
                    currentWheelPositions.rl.x, currentWheelPositions.rl.y, 
                    slideIntensity, 2.8
                );
                physicsManager.skids.addSegment(
                    this.prevWheelPositions.rr.x, this.prevWheelPositions.rr.y, 
                    currentWheelPositions.rr.x, currentWheelPositions.rr.y, 
                    slideIntensity, 2.8
                );
            }

            // Spawn smoke particles (more smoke at rear wheels during drift)
            if (Math.random() < 0.45 && surfaceType !== 'ice') {
                physicsManager.particles.spawnSmoke(rlX, rlY, 1, surfaceType);
                physicsManager.particles.spawnSmoke(rrX, rrY, 1, surfaceType);
            }
        }

        // Exhaust backfires/smoke on heavy acceleration
        if (this.controls.forward && Math.random() < 0.15) {
            physicsManager.particles.spawnExhaust(rlX - cos * 3, rlY - sin * 3, this.angle);
        }

        // Cyberpunk Nitro boost flame/exhaust sparks
        if (this.nitroActive) {
            const exhaustX = this.x - halfH * cos;
            const exhaustY = this.y - halfH * sin;
            const backAngle = this.angle + Math.PI + (Math.random() - 0.5) * 0.4;
            const sparkSpeed = 3 + Math.random() * 5;
            const sparkVx = Math.cos(backAngle) * sparkSpeed + this.vx * 0.5;
            const sparkVy = Math.sin(backAngle) * sparkSpeed + this.vy * 0.5;
            const neonColor = Math.random() < 0.5 ? '#00f0ff' : '#cc00ff';
            physicsManager.particles.spawn(
                exhaustX, exhaustY,
                sparkVx, sparkVy,
                neonColor,
                1.5 + Math.random() * 2,
                15 + Math.random() * 15,
                'spark'
            );
            if (Math.random() < 0.3) {
                physicsManager.particles.spawn(
                    exhaustX, exhaustY,
                    Math.cos(backAngle) * 2, Math.sin(backAngle) * 2,
                    'rgba(0, 240, 255, 0.2)',
                    4 + Math.random() * 4,
                    20,
                    'smoke'
                );
            }
        }

        // Wet rain tire spray
        if (physicsManager && physicsManager.isRaining && Math.abs(this.speed) > 1.5) {
            const wheels = [{ x: rlX, y: rlY }, { x: rrX, y: rrY }];
            if (Math.abs(this.speed) > 4.0) {
                wheels.push({ x: flX, y: flY });
                wheels.push({ x: frX, y: frY });
            }
            for (const wheel of wheels) {
                if (Math.random() < 0.35) {
                    const backAngle = this.angle + Math.PI + (Math.random() - 0.5) * 0.5;
                    const spraySpeed = 1 + Math.random() * this.speed * 0.3;
                    const vx = Math.cos(backAngle) * spraySpeed + (Math.random() - 0.5) * 0.5;
                    const vy = Math.sin(backAngle) * spraySpeed + (Math.random() - 0.5) * 0.5;
                    physicsManager.particles.spawn(
                        wheel.x, wheel.y,
                        vx, vy,
                        'rgba(180, 220, 255, 0.35)',
                        1.5 + Math.random() * 2,
                        10 + Math.random() * 10,
                        'smoke'
                    );
                }
            }
        }

        this.prevWheelPositions = currentWheelPositions;
    }

    drawHeadlights(ctx) {
        ctx.save();
        const beamLength = 140;
        const beamWidth = 65;
        const hlx = [-this.width / 3, this.width / 3];
        
        for (const x of hlx) {
            ctx.save();
            ctx.translate(x, this.height / 2);
            
            // Draw linear gradient projection beam
            const grad = ctx.createLinearGradient(0, 0, 0, beamLength);
            grad.addColorStop(0, 'rgba(255, 255, 230, 0.45)');
            grad.addColorStop(0.3, 'rgba(255, 255, 200, 0.18)');
            grad.addColorStop(1, 'rgba(255, 255, 200, 0)');
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(-beamWidth / 2, beamLength);
            ctx.lineTo(beamWidth / 2, beamLength);
            ctx.closePath();
            ctx.fill();
            
            // Draw glowing bulb radial aura
            const bulbGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 8);
            bulbGrad.addColorStop(0, '#ffffff');
            bulbGrad.addColorStop(0.4, 'rgba(255, 255, 220, 0.85)');
            bulbGrad.addColorStop(1, 'rgba(255, 255, 220, 0)');
            ctx.fillStyle = bulbGrad;
            ctx.beginPath();
            ctx.arc(0, 0, 8, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.restore();
        }
        ctx.restore();
    }

    drawBrakeLights(ctx) {
        ctx.save();
        const isBraking = this.controls.backward || this.controls.handbrake;
        const glowLength = isBraking ? 45 : 15;
        const glowWidth = isBraking ? 35 : 10;
        const color = isBraking ? 'rgba(255, 30, 30, 0.5)' : 'rgba(200, 10, 10, 0.15)';
        const bulbColor = isBraking ? '#ff2222' : '#990000';
        
        const blx = [-this.width / 3, this.width / 3];
        for (const x of blx) {
            ctx.save();
            ctx.translate(x, -this.height / 2);
            
            // Draw linear gradient projection beam pointing back (-y)
            const grad = ctx.createLinearGradient(0, 0, 0, -glowLength);
            grad.addColorStop(0, color);
            grad.addColorStop(1, 'rgba(255, 0, 0, 0)');
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(-glowWidth / 2, -glowLength);
            ctx.lineTo(glowWidth / 2, -glowLength);
            ctx.closePath();
            ctx.fill();
            
            // Draw glowing tail bulb radial aura
            const bulbGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, isBraking ? 8 : 4);
            bulbGrad.addColorStop(0, '#ffffff');
            bulbGrad.addColorStop(0.3, bulbColor);
            bulbGrad.addColorStop(1, 'rgba(255, 0, 0, 0)');
            ctx.fillStyle = bulbGrad;
            ctx.beginPath();
            ctx.arc(0, 0, isBraking ? 8 : 4, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.restore();
        }
        ctx.restore();
    }

    draw(ctx, theme) {
        if (window.App && window.App.gameMode === 'stealth') {
            this.drawStealth(ctx, theme);
            return;
        }

        // Draw speed ghosting trails in world coordinates first
        if (this.ghostPositions && this.ghostPositions.length > 0) {
            for (let i = 0; i < this.ghostPositions.length; i++) {
                const pos = this.ghostPositions[i];
                const alpha = ((i + 1) / (this.ghostPositions.length + 2)) * 0.28;
                ctx.save();
                ctx.translate(pos.x, pos.y);
                ctx.rotate(pos.angle - Math.PI / 2);
                
                ctx.fillStyle = this.color;
                ctx.globalAlpha = alpha;
                
                // Draw a sleek ghost silhouette
                ctx.beginPath();
                ctx.moveTo(-this.width / 2, -this.height / 2);
                ctx.lineTo(this.width / 2, -this.height / 2);
                ctx.lineTo(this.width / 2 - 1, this.height / 2 - 4);
                ctx.lineTo(this.width / 3, this.height / 2);
                ctx.lineTo(-this.width / 3, this.height / 2);
                ctx.lineTo(-this.width / 2 + 1, this.height / 2 - 4);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle - Math.PI / 2);

        // Draw Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(-this.width / 2 + 3, -this.height / 2 + 3, this.width, this.height);

        // Draw Wheels
        ctx.fillStyle = '#080808';
        const wheelW = 4;
        const wheelH = 8;
        // Rear Left
        ctx.fillRect(-this.width / 2 - wheelW + 1, -this.height / 3, wheelW, wheelH);
        // Rear Right
        ctx.fillRect(this.width / 2 - 1, -this.height / 3, wheelW, wheelH);

        // Front wheels turn slightly
        ctx.save();
        ctx.translate(-this.width / 2 - wheelW + 1, this.height / 3 + wheelH / 2);
        if (this.controls.left) ctx.rotate(-0.35);
        if (this.controls.right) ctx.rotate(0.35);
        ctx.fillRect(0, -wheelH / 2, wheelW, wheelH);
        ctx.restore();

        ctx.save();
        ctx.translate(this.width / 2 - 1, this.height / 3 + wheelH / 2);
        if (this.controls.left) ctx.rotate(-0.35);
        if (this.controls.right) ctx.rotate(0.35);
        ctx.fillRect(0, -wheelH / 2, wheelW, wheelH);
        ctx.restore();

        // Draw Car Body
        if (this.isTaxi) {
            ctx.fillStyle = '#ffb703';
        } else {
            ctx.fillStyle = this.color;
        }
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        
        // Curved sleek polygon body
        ctx.beginPath();
        ctx.moveTo(-this.width / 2, -this.height / 2);
        ctx.lineTo(this.width / 2, -this.height / 2);
        ctx.lineTo(this.width / 2 - 1, this.height / 2 - 4);
        ctx.lineTo(this.width / 3, this.height / 2);
        ctx.lineTo(-this.width / 3, this.height / 2);
        ctx.lineTo(-this.width / 2 + 1, this.height / 2 - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Checkered stripes & TAXI sign on top for premium aesthetics
        if (this.isTaxi) {
            ctx.save();
            ctx.fillStyle = '#000000';
            const stripeW = 2;
            const stripeH = 3;
            // Left/Right side checkered strip pattern
            for (let yOffset = -this.height / 3; yOffset < this.height / 3; yOffset += stripeH * 2) {
                // Left stripe
                ctx.fillRect(-this.width / 2 + 1, yOffset, stripeW, stripeH);
                ctx.fillRect(-this.width / 2 + 1 + stripeW, yOffset + stripeH, stripeW, stripeH);
                // Right stripe
                ctx.fillRect(this.width / 2 - 1 - stripeW * 2, yOffset, stripeW, stripeH);
                ctx.fillRect(this.width / 2 - 1 - stripeW, yOffset + stripeH, stripeW, stripeH);
            }
            
            // TAXI Light bar on the roof
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 0.8;
            ctx.fillRect(-4, -2, 8, 3.5);
            ctx.strokeRect(-4, -2, 8, 3.5);
            
            // Tiny neon glow for the sign
            ctx.shadowBlur = 4;
            ctx.shadowColor = '#ffb703';
            
            ctx.fillStyle = '#000000';
            ctx.font = 'bold 4.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('TAXI', 0, -0.2);
            ctx.restore();
        }

        // Glass windshield
        ctx.fillStyle = 'rgba(0, 240, 255, 0.45)';
        ctx.beginPath();
        ctx.moveTo(-this.width / 3, this.height / 8);
        ctx.lineTo(this.width / 3, this.height / 8);
        ctx.lineTo(this.width / 4, -this.height / 8);
        ctx.lineTo(-this.width / 4, -this.height / 8);
        ctx.closePath();
        ctx.fill();

        // Neon spoiler (cyberpunk highlight)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.strokeStyle = this.isPlayer ? 'var(--accent)' : 'var(--secondary)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-this.width / 2 - 2, -this.height / 2 + 1);
        ctx.lineTo(this.width / 2 + 2, -this.height / 2 + 1);
        ctx.stroke();

        // Headlights & Light Projection Beams
        ctx.fillStyle = '#ffffcc';
        ctx.fillRect(-this.width / 3, this.height / 2 - 2, 3, 2);
        ctx.fillRect(this.width / 3 - 3, this.height / 2 - 2, 3, 2);
        this.drawHeadlights(ctx);

        // Brakelights & Glow Beams
        ctx.fillStyle = this.controls.backward || this.controls.handbrake ? '#ff0000' : '#880000';
        ctx.fillRect(-this.width / 3, -this.height / 2, 3, 2);
        ctx.fillRect(this.width / 3 - 3, -this.height / 2, 3, 2);
        this.drawBrakeLights(ctx);

        ctx.restore();
    }

    // Check collision with obstacles/walls (represented as line segments)
    checkWallCollisions(walls, physicsManager) {
        if (this.crashCooldown > 0) return;

        const carRadius = Math.hypot(this.width, this.height) / 2 - 2;

        for (const wall of walls) {
            // Find closest point on wall segment to car center
            const closest = Vec2.closestPointOnSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
            const dist = Vec2.dist(this.x, this.y, closest.x, closest.y);

            if (dist < carRadius) {
                // Collision!
                // 1. Compute Normal vector
                let normX = this.x - closest.x;
                let normY = this.y - closest.y;
                const normal = Vec2.normalize(normX, normY);

                // 2. Resolve position overlap (push car out of wall)
                const overlap = carRadius - dist;
                this.x += normal.x * overlap;
                this.y += normal.y * overlap;

                // 3. Resolve velocity: elastic reflection with energy loss
                const bounce = 0.35; // bounce coefficient
                const velDotNorm = Vec2.dot(this.vx, this.vy, normal.x, normal.y);
                
                if (velDotNorm < 0) { // Moving towards the wall
                    this.vx = (this.vx - 2 * velDotNorm * normal.x) * bounce;
                    this.vy = (this.vy - 2 * velDotNorm * normal.y) * bounce;
                    this.speed *= -bounce; // reverse forward scalar
                }

                // 4. Effects: Sparks & Cooldown
                physicsManager.particles.spawnSparks(closest.x, closest.y, normal.x, normal.y, 10);
                this.crashCooldown = 10; // Prevent consecutive hits

                // Trigger vibration/camera shake if player
                if (this.isPlayer && window.triggerCameraShake) {
                    window.triggerCameraShake(Math.abs(velDotNorm) * 2.5);
                }
            }
        }
    }

    takeDamage(amount) {
        if (this.hp <= 0) return;
        this.hp = Math.max(0, this.hp - amount);
        
        // Spawn blood particles
        if (window.App && window.App.physics) {
            const pm = window.App.physics;
            for (let i = 0; i < 15; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 1 + Math.random() * 3;
                pm.particles.spawn(this.x, this.y, Math.cos(angle) * speed, Math.sin(angle) * speed, 'rgba(239, 68, 68, 0.7)', 2 + Math.random() * 2, 20 + Math.random() * 20, 'smoke');
            }
        }
        
        // Flash screen for player
        if (this.isPlayer && window.triggerCameraShake) {
            window.triggerCameraShake(8);
            if (window.App.ui) {
                window.App.ui.showToast(`Bị trúng đạn! HP còn ${this.hp}%`);
            }
        }
        
        // Check Death
        if (this.hp <= 0) {
            if (this.isPlayer) {
                if (window.App) window.App.handleMissionFailed();
            } else {
                // Destroy guard
                if (window.App) window.App.handleGuardEliminated(this);
            }
        }
    }

    updateStealth(physicsManager) {
        // Initialize fields if not present
        if (this.hp === undefined) {
            this.hp = 100;
            this.maxHp = 100;
            this.ammo = 12;
            this.maxAmmo = 12;
            this.isReloading = false;
            this.reloadTimer = 0;
            this.noiseRadius = 0;
            this.isSneaking = false;
            this.alertState = 'PATROL';
        }

        // Handle reloading timer
        if (this.isReloading) {
            this.reloadTimer--;
            if (this.reloadTimer <= 0) {
                this.ammo = this.maxAmmo;
                this.isReloading = false;
                if (this.isPlayer && window.App && window.App.ui) {
                    window.App.ui.showToast("Đã nạp đạn xong!");
                }
            }
        }

        if (this.isPlayer) {
            // 1. Heading Angle (Orient to Mouse)
            if (window.App && window.App.mouseWorldX !== undefined) {
                const dx = window.App.mouseWorldX - this.x;
                const dy = window.App.mouseWorldY - this.y;
                this.angle = Math.atan2(dy, dx);
            }

            // 2. 8-Direction translation movement
            let moveX = 0;
            let moveY = 0;
            if (this.controls.forward) moveY -= 1;
            if (this.controls.backward) moveY += 1;
            if (this.controls.left) moveX -= 1;
            if (this.controls.right) moveX += 1;

            // Use handbrake (Space) or Nitro (Shift) to sneak!
            this.isSneaking = this.controls.nitro || this.controls.handbrake;

            let currentSpeed = this.isSneaking ? 1.8 : 3.6;
            if (moveX !== 0 && moveY !== 0) {
                const len = Math.hypot(moveX, moveY);
                moveX /= len;
                moveY /= len;
            }

            this.vx = moveX * currentSpeed;
            this.vy = moveY * currentSpeed;
            
            this.x += this.vx;
            this.y += this.vy;

            // Resolve wall collisions
            this.resolveStealthCollisions();

            // Noise Radius calculations
            const moving = Math.hypot(this.vx, this.vy) > 0.1;
            if (moving) {
                this.noiseRadius = this.isSneaking ? 15 : 120;
                // Periodic walking sound emission
                if (Math.random() < (this.isSneaking ? 0.02 : 0.07) && physicsManager) {
                    physicsManager.spawnSoundWave(this.x, this.y, this.noiseRadius, true);
                }
            } else {
                this.noiseRadius = 0;
            }

            // Mock driving telemetry statistics to render stealth stats dynamically!
            // Alert level mapped to speedometer speed
            this.speed = (window.App.alertLevel || 0) * 1.8;
            // Noise decibels mapped to RPM engine scale
            const dbNoise = Math.min(100, Math.max(0, this.noiseRadius * 0.18 + (this.isReloading ? 20 : 0)));
            this.rpm = 800 + dbNoise * 77;
        } else {
            // Guard specific updates are handled inside ai.js
        }
    }

    resolveStealthCollisions() {
        const charRadius = 10;
        const walls = (window.App && window.App.editor) ? window.App.editor.barriers : [];
        for (const wall of walls) {
            if (wall.isLaser && wall.isDeactivated) continue;
            
            const closest = Vec2.closestPointOnSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
            const dist = Vec2.dist(this.x, this.y, closest.x, closest.y);
            if (dist < charRadius) {
                const normX = this.x - closest.x;
                const normY = this.y - closest.y;
                const normal = Vec2.normalize(normX, normY);
                const overlap = charRadius - dist;
                this.x += normal.x * overlap;
                this.y += normal.y * overlap;

                // Deal electrical damage if active laser
                if (wall.isLaser && this.isPlayer && this.hp > 0) {
                    this.takeDamage(1); // 1 HP damage per frame of laser contact
                    if (window.App && window.App.physics) {
                        window.App.physics.particles.spawnSparks(closest.x, closest.y, normal.x, normal.y, 2);
                    }
                }
            }
        }
    }

    drawStealth(ctx, theme) {
        if (this.hp <= 0) {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.fillStyle = 'rgba(100, 100, 100, 0.4)';
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            // Draw an X mark inside
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(-4, -4); ctx.lineTo(4, 4);
            ctx.moveTo(4, -4); ctx.lineTo(-4, 4);
            ctx.stroke();
            
            ctx.restore();
            return;
        }

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);

        // Character color mapping
        let glowColor = '#00f0ff'; // Cyan for player
        let bodyColor = '#100a1c';
        
        if (!this.isPlayer) {
            const state = this.alertState || 'PATROL';
            if (state === 'PATROL') {
                glowColor = '#38bdf8'; // Blue
            } else if (state === 'SUSPICIOUS') {
                glowColor = '#ffb703'; // Yellow
            } else {
                glowColor = '#ef4444'; // Red
            }
        }

        // Draw flashlight beam
        this.drawStealthLight(ctx, glowColor);

        // Core Operative Ring with Neon shadow glow
        ctx.shadowBlur = 10;
        ctx.shadowColor = glowColor;

        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hands & Neon Pistol
        ctx.fillStyle = glowColor;
        ctx.fillRect(8, 3, 7, 3); // Right hand holding weapon
        ctx.fillStyle = '#64748b';
        ctx.fillRect(12, 1, 5, 2.5); // Pistol barrel

        if (this.isPlayer) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#00f0ff';
            ctx.beginPath();
            ctx.arc(-3, 0, 3, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#475569';
            ctx.fillRect(-6, -6, 3, 12);
        }

        ctx.restore();

        // Hover Alert Icons over guards
        if (!this.isPlayer) {
            const state = this.alertState || 'PATROL';
            if (state === 'SUSPICIOUS') {
                ctx.save();
                ctx.fillStyle = '#ffb703';
                ctx.font = 'bold 18px "Outfit", sans-serif';
                ctx.textAlign = 'center';
                ctx.shadowBlur = 4;
                ctx.shadowColor = '#ffb703';
                ctx.fillText('?', this.x, this.y - 18);
                ctx.restore();
            } else if (state === 'COMBAT') {
                ctx.save();
                ctx.fillStyle = '#ef4444';
                ctx.font = 'bold 20px "Outfit", sans-serif';
                ctx.textAlign = 'center';
                ctx.shadowBlur = 4;
                ctx.shadowColor = '#ef4444';
                ctx.fillText('!', this.x, this.y - 20);
                ctx.restore();
            }
        }

        // Circular reloading meter around character
        if (this.isPlayer && this.isReloading && this.reloadTimer > 0) {
            const progress = 1 - this.reloadTimer / 90; // 1.5s
            ctx.save();
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(this.x, this.y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
            ctx.stroke();
            ctx.restore();
        }
    }

    drawStealthLight(ctx, glowColor) {
        ctx.save();
        const length = 200;
        const halfAngle = 0.4; // 23 degrees each side
        
        const hexToRgba = (hex, alpha) => {
            if (hex.startsWith('#')) {
                const r = parseInt(hex.slice(1, 3), 16);
                const g = parseInt(hex.slice(3, 5), 16);
                const b = parseInt(hex.slice(5, 7), 16);
                return `rgba(${r}, ${g}, ${b}, ${alpha})`;
            }
            return hex;
        };
        
        const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, length);
        const opacity = this.isPlayer ? 0.12 : 0.18;
        const midOpacity = this.isPlayer ? 0.08 : 0.12;
        
        grad.addColorStop(0, hexToRgba(glowColor, opacity));
        grad.addColorStop(0.3, hexToRgba(glowColor, midOpacity));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, length, -halfAngle, halfAngle);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
}

// Global Physics Manager Object
class PhysicsManager {
    constructor() {
        this.particles = new ParticleSystem();
        this.skids = new TireTrackManager();
        this.isRaining = false;
        this.bullets = [];
        this.soundWaves = [];
    }

    spawnSoundWave(x, y, maxRadius, isFootstep = false) {
        const wave = new SoundWave(x, y, maxRadius, isFootstep);
        this.soundWaves.push(wave);
        
        // Alert guards within the sound sphere immediately
        const guards = (window.App && window.App.aiCars) ? window.App.aiCars : [];
        for (const guard of guards) {
            if (guard.hp > 0 && Vec2.dist(x, y, guard.x, guard.y) < maxRadius) {
                // If it's a gunshot (large noise) or guard is close, make them suspicious/combat
                if (guard.alertState !== 'COMBAT') {
                    const dist = Vec2.dist(x, y, guard.x, guard.y);
                    if (!isFootstep || dist < 80) {
                        guard.alertState = 'SUSPICIOUS';
                        // Investigate the sound source!
                        guard.investigateX = x;
                        guard.investigateY = y;
                        guard.investigateTimer = 300; // Look around for 5 seconds
                        guard.alertLevel = Math.max(guard.alertLevel || 0, isFootstep ? 40 : 80);
                    }
                }
            }
        }
    }

    spawnBullet(x, y, vx, vy, isPlayerOwned) {
        const b = new Bullet(x, y, vx, vy, isPlayerOwned);
        this.bullets.push(b);
    }

    update() {
        this.particles.update();
        this.skids.update();
        
        // Update stealth entities
        this.bullets = this.bullets.filter(b => {
            b.update(this);
            return b.alive;
        });
        
        this.soundWaves = this.soundWaves.filter(w => {
            w.update();
            return w.alive;
        });
    }

    draw(ctx) {
        // Draw sound waves under everything
        for (const wave of this.soundWaves) {
            wave.draw(ctx);
        }

        this.skids.draw(ctx);
        
        // Draw Taxi hologram markers if active
        if (window.App && window.App.gameMode === 'taxi') {
            window.App.drawTaxiHologram(ctx);
        }
        
        this.particles.draw(ctx);

        // Draw bullets on top
        for (const bullet of this.bullets) {
            bullet.draw(ctx);
        }
    }

    clear() {
        this.particles = new ParticleSystem();
        this.skids.clear();
        this.bullets = [];
        this.soundWaves = [];
    }
}

// Line segment intersection formula: checks if segment (x1, y1) to (x2, y2) intersects with (x3, y3) to (x4, y4)
function checkLineIntersection(x1, y1, x2, y2, x3, y3, x4, y4) {
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (denom === 0) return null; // Parallel
    
    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
    
    // Is intersection on both segments?
    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
        return {
            x: x1 + ua * (x2 - x1),
            y: y1 + ua * (y2 - y1)
        };
    }
    return null;
}

// Bullet Class representing active projectile
class Bullet {
    constructor(x, y, vx, vy, isPlayerOwned) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.isPlayerOwned = isPlayerOwned;
        this.alive = true;
        this.damage = 34; // 3 shots to kill a guard or player
    }

    update(physicsManager) {
        if (!this.alive) return;

        const prevX = this.x;
        const prevY = this.y;
        this.x += this.vx;
        this.y += this.vy;

        // 1. Wall collision via line segment intersection
        const barriers = (window.App && window.App.editor) ? window.App.editor.barriers : [];
        for (const wall of barriers) {
            if (wall.isLaser && wall.isDeactivated) continue;
            
            const intersect = checkLineIntersection(prevX, prevY, this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
            if (intersect) {
                if (physicsManager && physicsManager.particles) {
                    const norm = Vec2.normalize(-this.vx, -this.vy);
                    physicsManager.particles.spawnSparks(intersect.x, intersect.y, norm.x, norm.y, 6);
                }
                this.alive = false;
                return;
            }
        }

        // 2. Character collision
        if (this.isPlayerOwned) {
            const guards = (window.App && window.App.aiCars) ? window.App.aiCars : [];
            for (const guard of guards) {
                if (guard.hp > 0 && Vec2.dist(this.x, this.y, guard.x, guard.y) < 14) {
                    guard.takeDamage(this.damage);
                    if (guard.alertState !== 'COMBAT') {
                        guard.alertState = 'COMBAT';
                        guard.alertLevel = 100;
                        alertNearbyGuards(guard.x, guard.y, 400);
                    }
                    this.alive = false;
                    return;
                }
            }
        } else {
            const player = (window.App && window.App.player) ? window.App.player : null;
            if (player && player.hp > 0 && Vec2.dist(this.x, this.y, player.x, player.y) < 14) {
                player.takeDamage(this.damage);
                this.alive = false;
                return;
            }
        }

        // 3. Screen bounds or max lifetime fallback
        if (this.x < -2000 || this.x > 6000 || this.y < -2000 || this.y > 6000) {
            this.alive = false;
        }
    }

    draw(ctx) {
        if (!this.alive) return;
        ctx.save();
        ctx.strokeStyle = this.isPlayerOwned ? '#00f0ff' : '#ef4444';
        ctx.lineWidth = 3;
        ctx.shadowBlur = 8;
        ctx.shadowColor = this.isPlayerOwned ? '#00f0ff' : '#ef4444';
        ctx.beginPath();
        const angle = Math.atan2(this.vy, this.vx);
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x - Math.cos(angle) * 12, this.y - Math.sin(angle) * 12);
        ctx.stroke();
        ctx.restore();
    }
}

// SoundWave Class representing expanding audible sound rings
class SoundWave {
    constructor(x, y, maxRadius, isFootstep = false) {
        this.x = x;
        this.y = y;
        this.maxRadius = maxRadius;
        this.radius = 0;
        this.growthRate = isFootstep ? 4 : 12;
        this.alive = true;
        this.isFootstep = isFootstep;
    }

    update() {
        if (!this.alive) return;
        this.radius += this.growthRate;
        if (this.radius >= this.maxRadius) {
            this.alive = false;
        }
    }

    draw(ctx) {
        if (!this.alive) return;
        ctx.save();
        const progress = this.radius / this.maxRadius;
        const alpha = (1 - progress) * 0.4;
        
        ctx.strokeStyle = this.isFootstep ? `rgba(239, 239, 239, ${alpha})` : `rgba(255, 183, 3, ${alpha})`;
        ctx.lineWidth = this.isFootstep ? 1.5 : 3;
        ctx.shadowBlur = this.isFootstep ? 0 : 8;
        ctx.shadowColor = '#ffb703';
        
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
}

function alertNearbyGuards(sourceX, sourceY, radius) {
    const guards = (window.App && window.App.aiCars) ? window.App.aiCars : [];
    for (const guard of guards) {
        if (guard.hp > 0 && Vec2.dist(sourceX, sourceY, guard.x, guard.y) < radius) {
            if (guard.alertState !== 'COMBAT') {
                guard.alertState = 'SUSPICIOUS';
                guard.investigateX = sourceX;
                guard.investigateY = sourceY;
                guard.investigateTimer = 300;
                guard.alertLevel = Math.max(guard.alertLevel || 0, 75);
            }
        }
    }
}

// Attach classes to window to make them available to other modules
window.Vec2 = Vec2;
window.Car = Car;
window.PhysicsManager = PhysicsManager;
window.Bullet = Bullet;
window.SoundWave = SoundWave;
window.checkLineIntersection = checkLineIntersection;
window.alertNearbyGuards = alertNearbyGuards;
