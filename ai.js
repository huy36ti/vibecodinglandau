/* ----------------------------------------------------
   VELOCE 2D RACING ENGINE - ARTIFICIAL INTELLIGENCE
   Upgraded for "Silent Infiltrator" Guard FSM Patrol, Suspicious & Combat AI
---------------------------------------------------- */

class AICar extends Car {
    constructor(x, y, angle = 0, color = '#ff4444') {
        super(x, y, angle, false, color);
        
        // AI specific states for racing
        this.targetCheckpointIdx = 0;
        this.stuckTimer = 0;
        this.reverseTimer = 0;
        this.aiSpeedMultiplier = 0.9;
        
        // Custom physics tuning for AI to make them feel slightly different
        this.config.driftFactor = 0.95; // a bit tighter curves

        // Stealth FSM parameters
        this.alertState = 'PATROL'; // PATROL, SUSPICIOUS, COMBAT
        this.alertLevel = 0;        // 0 - 100
        this.patrolPath = [];
        this.patrolIndex = 0;
        this.investigateX = null;
        this.investigateY = null;
        this.investigateTimer = 0;
        this.shootCooldown = 0;
        this.sweepAngle = 0;
        this.sweepDirection = 1;
    }

    rotateTowards(targetAngle) {
        let diff = targetAngle - this.angle;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        const maxRot = 0.08;
        this.angle += Math.max(-maxRot, Math.min(maxRot, diff));
    }

    updateAI(checkpoints, walls, physicsManager, surfaceType) {
        if (window.App && window.App.gameMode === 'stealth') {
            this.updateStealthAI(physicsManager);
            return;
        }

        // --- Standard Racing AI ---
        if (!checkpoints || checkpoints.length === 0) {
            this.controls.forward = false;
            this.controls.backward = false;
            this.controls.left = false;
            this.controls.right = false;
            this.controls.handbrake = false;
            super.update(physicsManager, surfaceType);
            return;
        }

        this.targetCheckpointIdx = (this.currentCheckpoint + 1) % checkpoints.length;
        const activeTarget = checkpoints[this.targetCheckpointIdx];
        
        const dx = activeTarget.x - this.x;
        const dy = activeTarget.y - this.y;
        const targetAngle = Math.atan2(dy, dx);
        
        let angleDiff = targetAngle - this.angle;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

        this.controls.forward = false;
        this.controls.backward = false;
        this.controls.left = false;
        this.controls.right = false;
        this.controls.handbrake = false;

        if (Math.abs(this.speed) < 0.2 && this.reverseTimer === 0 && !this.controls.backward) {
            this.stuckTimer++;
            if (this.stuckTimer > 60) {
                this.reverseTimer = 45;
                this.stuckTimer = 0;
            }
        } else {
            this.stuckTimer = 0;
        }

        if (this.reverseTimer > 0) {
            this.reverseTimer--;
            this.controls.backward = true;
            if (angleDiff > 0) {
                this.controls.left = true;
            } else {
                this.controls.right = true;
            }
        } else {
            const baseEnginePower = 0.18 * this.aiSpeedMultiplier;
            this.config.enginePower = baseEnginePower;

            const steerThreshold = 0.1;
            if (angleDiff > steerThreshold) {
                this.controls.right = true;
            } else if (angleDiff < -steerThreshold) {
                this.controls.left = true;
            }

            const absDiff = Math.abs(angleDiff);
            if (absDiff < 0.25) {
                this.controls.forward = true;
            } else if (absDiff < 0.65) {
                this.controls.forward = true;
                this.config.enginePower = baseEnginePower * 0.7;
            } else {
                if (this.speed > 3.0) {
                    this.controls.backward = true;
                    if (Math.random() < 0.15) {
                        this.controls.handbrake = true;
                    }
                } else {
                    this.controls.forward = true;
                    this.config.enginePower = baseEnginePower * 0.4;
                }
            }
        }

        super.update(physicsManager, surfaceType);
        super.checkWallCollisions(walls, physicsManager);
    }

    updateStealthAI(physicsManager) {
        if (this.hp <= 0) {
            this.vx = 0;
            this.vy = 0;
            return;
        }

        const player = (window.App && window.App.player) ? window.App.player : null;
        if (!player) return;

        // 1. Flashlight sweep back-and-forth
        this.sweepAngle += 0.015 * this.sweepDirection;
        if (Math.abs(this.sweepAngle) > 0.4) {
            this.sweepDirection *= -1;
        }

        // 2. Vision Check (60 degree cone, 220px range)
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const dist = Math.hypot(dx, dy);
        let playerSpotted = false;

        if (dist < 220 && player.hp > 0) {
            const angleToPlayer = Math.atan2(dy, dx);
            let diff = angleToPlayer - (this.angle + this.sweepAngle);
            while (diff < -Math.PI) diff += Math.PI * 2;
            while (diff > Math.PI) diff -= Math.PI * 2;

            if (Math.abs(diff) < 0.52) { // 60 degrees total (+- 30 deg)
                // Raycast to verify walls/lasers don't block view
                let blocked = false;
                const barriers = (window.App && window.App.editor) ? window.App.editor.barriers : [];
                for (const wall of barriers) {
                    if (wall.isLaser && wall.isDeactivated) continue;
                    // checkLineIntersection is global from physics.js
                    const intersect = window.checkLineIntersection(this.x, this.y, player.x, player.y, wall.x1, wall.y1, wall.x2, wall.y2);
                    if (intersect) {
                        blocked = true;
                        break;
                    }
                }

                if (!blocked) {
                    playerSpotted = true;
                    const rise = player.isSneaking ? 0.8 : 2.5;
                    this.alertLevel = Math.min(100, this.alertLevel + rise);

                    if (this.alertLevel >= 100) {
                        if (this.alertState !== 'COMBAT') {
                            this.alertState = 'COMBAT';
                            if (window.App.ui) {
                                window.App.ui.showToast("BỊ PHÁT HIỆN! Lực lượng an ninh đang nổ súng!");
                            }
                            window.alertNearbyGuards(this.x, this.y, 450);
                        }
                    } else {
                        if (this.alertState === 'PATROL') {
                            this.alertState = 'SUSPICIOUS';
                        }
                        this.investigateX = player.x;
                        this.investigateY = player.y;
                        this.investigateTimer = 180;
                    }
                }
            }
        }

        // Close range step sound or direct sensory detection
        if (!playerSpotted && dist < 45 && player.hp > 0 && !player.isSneaking) {
            playerSpotted = true;
            this.alertLevel = 100;
            this.alertState = 'COMBAT';
            window.alertNearbyGuards(this.x, this.y, 450);
        }

        // Alert decaying slowly if player is out of sight
        if (!playerSpotted) {
            this.alertLevel = Math.max(0, this.alertLevel - 0.12);
        }

        // 3. FSM Update
        if (this.alertState === 'COMBAT') {
            // Chase and shoot player
            const targetAngle = Math.atan2(dy, dx);
            this.rotateTowards(targetAngle);

            // Re-verify LOS
            let hasLOS = true;
            const barriers = (window.App && window.App.editor) ? window.App.editor.barriers : [];
            for (const wall of barriers) {
                if (wall.isLaser && wall.isDeactivated) continue;
                const intersect = window.checkLineIntersection(this.x, this.y, player.x, player.y, wall.x1, wall.y1, wall.x2, wall.y2);
                if (intersect) {
                    hasLOS = false;
                    break;
                }
            }

            if (hasLOS && player.hp > 0) {
                // Keep some distance to shoot comfortably
                if (dist > 120) {
                    this.vx = Math.cos(this.angle) * 2.6;
                    this.vy = Math.sin(this.angle) * 2.6;
                    this.x += this.vx;
                    this.y += this.vy;
                } else {
                    this.vx = 0;
                    this.vy = 0;
                }

                // Fire gunshot
                if (this.shootCooldown <= 0) {
                    this.shootCooldown = 50 + Math.random() * 25; // fire every ~1s
                    const bSpeed = 13;
                    const vx = Math.cos(this.angle) * bSpeed;
                    const vy = Math.sin(this.angle) * bSpeed;
                    if (physicsManager) {
                        physicsManager.spawnBullet(this.x + Math.cos(this.angle) * 15, this.y + Math.sin(this.angle) * 15, vx, vy, false);
                        physicsManager.spawnSoundWave(this.x, this.y, 450, false); // loud warning sound
                    }
                }
            } else {
                // Lose player from sight, go to last seen investigate coordinate
                this.investigateX = player.x;
                this.investigateY = player.y;
                this.alertState = 'SUSPICIOUS';
                this.investigateTimer = 240;
            }

            if (this.shootCooldown > 0) this.shootCooldown--;
        } 
        else if (this.alertState === 'SUSPICIOUS') {
            // Move to investigate source of sound or sight
            const invDx = this.investigateX - this.x;
            const invDy = this.investigateY - this.y;
            const invDist = Math.hypot(invDx, invDy);

            if (invDist < 25) {
                this.vx = 0;
                this.vy = 0;
                this.investigateTimer--;
                
                // Pan head rapidly to search area
                this.angle += 0.05 * this.sweepDirection;
                if (Math.random() < 0.03) this.sweepDirection *= -1;

                if (this.investigateTimer <= 0) {
                    this.alertState = 'PATROL';
                    this.alertLevel = 0;
                }
            } else {
                const targetAngle = Math.atan2(invDy, invDx);
                this.rotateTowards(targetAngle);
                this.vx = Math.cos(this.angle) * 1.8;
                this.vy = Math.sin(this.angle) * 1.8;
                this.x += this.vx;
                this.y += this.vy;
            }
        } 
        else {
            // PATROL Mode
            const checkpoints = (window.App && window.App.editor) ? window.App.editor.checkpoints : [];
            if (checkpoints.length === 0) {
                this.vx = 0;
                this.vy = 0;
                return;
            }

            // Assign patrol route checkpoints
            if (this.patrolPath.length === 0) {
                this.patrolPath = checkpoints.map((c, i) => i);
            }

            const pathIdx = this.patrolPath[this.patrolIndex % this.patrolPath.length];
            const target = checkpoints[pathIdx];

            if (target) {
                const patDx = target.x - this.x;
                const patDy = target.y - this.y;
                const patDist = Math.hypot(patDx, patDy);

                if (patDist < 30) {
                    this.patrolIndex++;
                } else {
                    const targetAngle = Math.atan2(patDy, patDx);
                    this.rotateTowards(targetAngle);
                    this.vx = Math.cos(this.angle) * 1.2;
                    this.vy = Math.sin(this.angle) * 1.2;
                    this.x += this.vx;
                    this.y += this.vy;
                }
            }
        }

        // Apply obstacle collisions to stay inside rooms
        this.resolveStealthCollisions();
    }
}

window.AICar = AICar;
