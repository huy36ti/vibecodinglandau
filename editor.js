/* ----------------------------------------------------
   VELOCE 2D RACING ENGINE - TRACK & MAP EDITOR
---------------------------------------------------- */

class TrackEditor {
    constructor(worldWidth = 2400, worldHeight = 1600) {
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;

        // Create Offscreen Canvases
        // 1. Terrain Canvas: Holds color keys for physics detection
        this.terrainCanvas = document.createElement('canvas');
        this.terrainCanvas.width = worldWidth;
        this.terrainCanvas.height = worldHeight;
        this.terrainCtx = this.terrainCanvas.getContext('2d', { willReadFrequently: true });

        // 2. Display Canvas: Caches the final rendered track look for performance
        this.displayCanvas = document.createElement('canvas');
        this.displayCanvas.width = worldWidth;
        this.displayCanvas.height = worldHeight;
        this.displayCtx = this.displayCanvas.getContext('2d');

        // Editor state
        this.strokes = [];       // Paint command history: {tool, x, y, size}
        this.barriers = [];      // Hard walls: {x1, y1, x2, y2}
        this.checkpoints = [];   // Checkpoints: {x, y, r, id}
        this.startLine = null;   // Start/Finish Line: {x1, y1, x2, y2}
        this.playerSpawn = { x: 400, y: 300, angle: 0 };
        this.aiSpawns = [];
        this.signs = [];

        // Colors used on the Physics (Terrain) Canvas to detect friction
        this.physicsColors = {
            road: '#ffffff',   // White = full grip
            grass: '#00ff00',  // Green = offroad slow
            sand: '#ffff00',   // Yellow = sand drag
            ice: '#0000ff'     // Blue = zero grip ice
        };

        // Theme Style Configurations
        this.themes = {
            cyberpunk: {
                bgGrid: '#0c0813',
                gridLine: 'rgba(112, 0, 255, 0.08)',
                road: '#1a1426',
                roadLine: '#00f0ff',
                grass: '#100a1c',
                grassDetail: 'rgba(236, 72, 153, 0.08)',
                sand: '#2e183b',
                sandDetail: '#7000ff',
                ice: '#0c2340',
                iceDetail: '#38bdf8',
                barrier: '#ff007f',
                barrierGlow: 'rgba(255, 0, 127, 0.5)',
                checkpoint: '#00f0ff'
            },
            asphalt: {
                bgGrid: '#1e2124',
                gridLine: 'rgba(255, 255, 255, 0.03)',
                road: '#2b2d30',
                roadLine: '#ffc107',
                grass: '#1f3a20',
                grassDetail: '#2d542e',
                sand: '#c29d66',
                sandDetail: '#b58e57',
                ice: '#5b7c8c',
                iceDetail: '#7ea4b8',
                barrier: '#ffffff',
                barrierGlow: 'rgba(224, 224, 224, 0.2)',
                checkpoint: '#ffc107'
            },
            desert: {
                bgGrid: '#281a0c',
                gridLine: 'rgba(249, 115, 22, 0.04)',
                road: '#3e2c1a',
                roadLine: '#f97316',
                grass: '#2b2316',
                grassDetail: '#362b1c',
                sand: '#d9a75d',
                sandDetail: '#c79348',
                ice: '#3f5966',
                iceDetail: '#547282',
                barrier: '#d97706',
                barrierGlow: 'rgba(217, 119, 6, 0.3)',
                checkpoint: '#f97316'
            },
            tundra: {
                bgGrid: '#0b1623',
                gridLine: 'rgba(56, 189, 248, 0.04)',
                road: '#162e49',
                roadLine: '#a5f3fc',
                grass: '#e0f2fe',
                grassDetail: '#bae6fd',
                sand: '#85a3b8',
                sandDetail: '#708fa6',
                ice: '#7dd3fc',
                iceDetail: '#e0f2fe',
                barrier: '#38bdf8',
                barrierGlow: 'rgba(56, 189, 248, 0.4)',
                checkpoint: '#38bdf8'
            }
        };

        this.currentTheme = 'cyberpunk';
        this.initializeEmptyMap();
    }

    initializeEmptyMap() {
        this.strokes = [];
        this.barriers = [];
        this.checkpoints = [];
        this.startLine = null;
        this.aiSpawns = null;
        this.signs = [];
        
        // Fill physics canvas with default background (black = Grass slow by default, or empty)
        this.terrainCtx.fillStyle = '#000000'; // Default is background (which registers as offroad)
        this.terrainCtx.fillRect(0, 0, this.worldWidth, this.worldHeight);

        this.rebuildDisplayCanvas();
    }

    // Dynamically resize both offscreen canvases (needed for large custom maps)
    resizeWorld(newWidth, newHeight) {
        if (this.worldWidth === newWidth && this.worldHeight === newHeight) return;
        this.worldWidth = newWidth;
        this.worldHeight = newHeight;

        this.terrainCanvas.width = newWidth;
        this.terrainCanvas.height = newHeight;

        this.displayCanvas.width = newWidth;
        this.displayCanvas.height = newHeight;

        // Re-acquire contexts after resize (canvas resize resets context state)
        this.terrainCtx = this.terrainCanvas.getContext('2d', { willReadFrequently: true });
        this.displayCtx = this.displayCanvas.getContext('2d');
    }

    // Paint terrain brush onto offscreen physics canvas
    paintTerrain(tool, x, y, size) {
        this.strokes.push({ tool, x, y, size });

        this.terrainCtx.save();
        this.terrainCtx.beginPath();
        this.terrainCtx.arc(x, y, size / 2, 0, Math.PI * 2);
        
        if (tool === 'eraser') {
            this.terrainCtx.fillStyle = '#000000'; // Erasing resets to empty grass/offroad
        } else {
            this.terrainCtx.fillStyle = this.physicsColors[tool];
        }
        
        this.terrainCtx.fill();
        this.terrainCtx.restore();

        // Dynamically update the visual layer at that spot
        this.drawStrokeVisual(tool, x, y, size);
    }

    // Draw an individual brush stroke visually to displayCanvas
    drawStrokeVisual(tool, x, y, size) {
        const theme = this.themes[this.currentTheme];
        this.displayCtx.save();
        this.displayCtx.beginPath();
        this.displayCtx.arc(x, y, size / 2, 0, Math.PI * 2);

        if (tool === 'eraser') {
            // Revert visual to background theme
            this.displayCtx.fillStyle = theme.bgGrid;
            this.displayCtx.fill();
            // Draw grid overlay segment back
            this.drawGridSegment(x - size, y - size, size * 2, size * 2);
        } else {
            this.displayCtx.fillStyle = theme[tool];
            this.displayCtx.fill();
            
            // Add subtle textures/details to specialized surfaces
            if (tool === 'grass') {
                this.displayCtx.fillStyle = theme.grassDetail;
                for (let i = 0; i < 3; i++) {
                    this.displayCtx.beginPath();
                    this.displayCtx.arc(x + (Math.random() - 0.5) * size * 0.4, y + (Math.random() - 0.5) * size * 0.4, size * 0.1, 0, Math.PI * 2);
                    this.displayCtx.fill();
                }
            } else if (tool === 'sand') {
                this.displayCtx.fillStyle = theme.sandDetail;
                this.displayCtx.beginPath();
                this.displayCtx.arc(x + (Math.random() - 0.5) * size * 0.2, y + (Math.random() - 0.5) * size * 0.2, size * 0.08, 0, Math.PI * 2);
                this.displayCtx.fill();
            } else if (tool === 'ice') {
                this.displayCtx.fillStyle = theme.iceDetail;
                this.displayCtx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
                this.displayCtx.beginPath();
                this.displayCtx.moveTo(x - size/4, y - size/4);
                this.displayCtx.lineTo(x + size/4, y + size/4);
                this.displayCtx.stroke();
            }
        }
        this.displayCtx.restore();
    }

    // Helper: draw grid background on specific area
    drawGridSegment(sx, sy, w, h) {
        const theme = this.themes[this.currentTheme];
        this.displayCtx.save();
        this.displayCtx.strokeStyle = theme.gridLine;
        this.displayCtx.lineWidth = 1;
        const gridSize = 40;

        const startX = Math.floor(Math.max(0, sx) / gridSize) * gridSize;
        const startY = Math.floor(Math.max(0, sy) / gridSize) * gridSize;
        const endX = Math.min(this.worldWidth, sx + w);
        const endY = Math.min(this.worldHeight, sy + h);

        for (let x = startX; x < endX; x += gridSize) {
            this.displayCtx.beginPath();
            this.displayCtx.moveTo(x, Math.max(0, sy));
            this.displayCtx.lineTo(x, endY);
            this.displayCtx.stroke();
        }
        for (let y = startY; y < endY; y += gridSize) {
            this.displayCtx.beginPath();
            this.displayCtx.moveTo(Math.max(0, sx), y);
            this.displayCtx.lineTo(endX, y);
            this.displayCtx.stroke();
        }
        this.displayCtx.restore();
    }

    // Replay all strokes and rebuild the visual/physics maps
    rebuildDisplayCanvas() {
        const theme = this.themes[this.currentTheme];

        // 1. Reset Display Canvas with background color
        this.displayCtx.fillStyle = theme.bgGrid;
        this.displayCtx.fillRect(0, 0, this.worldWidth, this.worldHeight);

        // Draw overall grid lines
        this.drawGridSegment(0, 0, this.worldWidth, this.worldHeight);

        // 2. Reset Physics Canvas
        this.terrainCtx.fillStyle = '#000000';
        this.terrainCtx.fillRect(0, 0, this.worldWidth, this.worldHeight);

        // 3. Replay strokes
        for (const stroke of this.strokes) {
            // Update physics offscreen
            this.terrainCtx.save();
            this.terrainCtx.beginPath();
            this.terrainCtx.arc(stroke.x, stroke.y, stroke.size / 2, 0, Math.PI * 2);
            this.terrainCtx.fillStyle = stroke.tool === 'eraser' ? '#000000' : this.physicsColors[stroke.tool];
            this.terrainCtx.fill();
            this.terrainCtx.restore();

            // Draw visual stroke
            this.drawStrokeVisual(stroke.tool, stroke.x, stroke.y, stroke.size);
        }
    }

    // Read surface type at specific world coordinates
    getSurfaceAt(x, y) {
        if (x < 0 || x >= this.worldWidth || y < 0 || y >= this.worldHeight) {
            return 'grass'; // Out of boundaries is grass/slow
        }

        const pixel = this.terrainCtx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
        const r = pixel[0];
        const g = pixel[1];
        const b = pixel[2];

        // Match color keys
        if (r > 200 && g > 200 && b < 50) return 'sand';   // Yellow
        if (r > 200 && g < 50 && b < 50) return 'road';    // Fallback/Red (not used directly, but good)
        if (r > 200 && g > 200 && b > 200) return 'road';  // White
        if (g > 200 && r < 50 && b < 50) return 'grass';   // Green
        if (b > 200 && r < 50 && g < 50) return 'ice';     // Blue

        return 'grass'; // default background is slow grass
    }

    // Wall placement
    addBarrier(x1, y1, x2, y2) {
        const barrier = { x1, y1, x2, y2 };
        this.barriers.push(barrier);
        return barrier;
    }

    // Checkpoint placement
    addCheckpoint(x, y, r = 70) {
        const order = this.checkpoints.length;
        this.checkpoints.push({ x, y, r, order });
    }

    // Set Start/Finish Line
    setStartLine(x1, y1, x2, y2) {
        this.startLine = { x1, y1, x2, y2 };
        // Determine player spawn: centered a bit behind the start line, pointing along the track
        this.playerSpawn.x = (x1 + x2) / 2;
        this.playerSpawn.y = (y1 + y2) / 2;
        
        // Compute direction of the start line to orient player spawn direction
        const dx = x2 - x1;
        const dy = y2 - y1;
        // Angle pointing perpendicular to the line segment
        this.playerSpawn.angle = Math.atan2(dx, -dy); 
    }

    // Change themes dynamically
    setTheme(themeName) {
        if (this.themes[themeName]) {
            this.currentTheme = themeName;
            this.rebuildDisplayCanvas();
        }
    }

    // Draw active layers (checkpoints, walls, start line) over the viewport
    drawOverlay(ctx, camera) {
        const theme = this.themes[this.currentTheme];
        ctx.save();

        // 1. Draw Start/Finish Line
        if (this.startLine) {
            ctx.save();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 6;
            ctx.setLineDash([8, 8]); // Checkered pattern
            ctx.beginPath();
            ctx.moveTo(this.startLine.x1, this.startLine.y1);
            ctx.lineTo(this.startLine.x2, this.startLine.y2);
            ctx.stroke();
            
            // Draw checkered border lines
            ctx.restore();
            ctx.save();
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(this.startLine.x1, this.startLine.y1);
            ctx.lineTo(this.startLine.x2, this.startLine.y2);
            ctx.stroke();
            ctx.restore();
        }

        // 2. Draw Checkpoints (Visualized transparently in sandbox mode)
        for (const cp of this.checkpoints) {
            ctx.save();
            ctx.strokeStyle = theme.checkpoint;
            ctx.fillStyle = theme.checkpoint + '10'; // 10% opacity
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, cp.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Label checkpoint numbers
            ctx.fillStyle = theme.checkpoint;
            ctx.font = 'bold 12px "JetBrains Mono"';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(cp.order + 1, cp.x, cp.y);
            ctx.restore();
        }

        // 3. Draw Barrier Walls
        ctx.save();
        for (const wall of this.barriers) {
            if (wall.isLaser) {
                if (wall.isDeactivated) {
                    // Faint dotted red indicator for hacked laser
                    ctx.save();
                    ctx.strokeStyle = 'rgba(239, 68, 68, 0.15)';
                    ctx.lineWidth = 2;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(wall.x1, wall.y1);
                    ctx.lineTo(wall.x2, wall.y2);
                    ctx.stroke();
                    ctx.restore();
                } else {
                    // Thick glowing red security laser
                    ctx.save();
                    ctx.strokeStyle = '#ef4444';
                    ctx.lineWidth = 5;
                    ctx.shadowBlur = 15;
                    ctx.shadowColor = '#ef4444';
                    ctx.beginPath();
                    ctx.moveTo(wall.x1, wall.y1);
                    ctx.lineTo(wall.x2, wall.y2);
                    ctx.stroke();
                    ctx.restore();
                }
            } else {
                ctx.save();
                ctx.strokeStyle = theme.barrier;
                ctx.lineWidth = 4;
                ctx.shadowBlur = 10;
                ctx.shadowColor = theme.barrierGlow;
                ctx.beginPath();
                ctx.moveTo(wall.x1, wall.y1);
                ctx.lineTo(wall.x2, wall.y2);
                ctx.stroke();
                ctx.restore();
            }
        }
        ctx.restore();

        // 3.5 Draw Stealth Interactive Entities
        if (window.App && window.App.gameMode === 'stealth') {
            // Draw Terminals
            if (window.App.terminals) {
                for (const term of window.App.terminals) {
                    ctx.save();
                    ctx.translate(term.x, term.y);
                    
                    // Outer glow ring
                    ctx.strokeStyle = term.hacked ? '#10b981' : '#00f0ff';
                    ctx.fillStyle = '#0f172a';
                    ctx.lineWidth = 2.5;
                    ctx.shadowBlur = term.hacked ? 5 : 10;
                    ctx.shadowColor = term.hacked ? '#10b981' : '#00f0ff';
                    
                    // Console stand
                    ctx.beginPath();
                    ctx.arc(0, 0, 12, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    
                    // Keyboard/Interface plate
                    ctx.fillStyle = term.hacked ? '#10b981' : '#00f0ff';
                    ctx.fillRect(-6, -2, 12, 4);

                    // Screen stand
                    ctx.fillStyle = '#475569';
                    ctx.fillRect(-2, -8, 4, 6);
                    
                    // Screen
                    ctx.fillStyle = '#1e293b';
                    ctx.strokeStyle = term.hacked ? '#10b981' : '#00f0ff';
                    ctx.lineWidth = 1.5;
                    ctx.fillRect(-8, -14, 16, 8);
                    ctx.strokeRect(-8, -14, 16, 8);

                    // Text labels
                    ctx.shadowBlur = 0;
                    ctx.fillStyle = '#fff';
                    ctx.font = 'bold 9px "Outfit", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(term.name, 0, -20);
                    
                    if (!term.hacked) {
                        ctx.fillStyle = '#00f0ff';
                        ctx.font = '7px "JetBrains Mono"';
                        ctx.fillText("[SPACE]", 0, 24);
                    } else {
                        ctx.fillStyle = '#10b981';
                        ctx.font = 'bold 7px "JetBrains Mono"';
                        ctx.fillText("ONLINE", 0, 24);
                    }
                    ctx.restore();
                }
            }

            // Draw Keycard
            if (window.App.keycard && !window.App.keycard.collected) {
                const kc = window.App.keycard;
                ctx.save();
                ctx.translate(kc.x, kc.y);

                // Golden pulsing glow
                const pulse = 1 + Math.sin(Date.now() * 0.005) * 0.2;
                ctx.shadowBlur = 12 * pulse;
                ctx.shadowColor = '#eab308';
                ctx.strokeStyle = '#eab308';
                ctx.lineWidth = 2;
                ctx.fillStyle = '#1e1b4b'; // dark indigo body

                ctx.beginPath();
                ctx.roundRect(-10, -6, 20, 12, 2);
                ctx.fill();
                ctx.stroke();

                // Chip detail inside card
                ctx.fillStyle = '#eab308';
                ctx.fillRect(-5, -3, 4, 6);

                ctx.fillStyle = '#fff';
                ctx.font = 'bold 8px "Outfit", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText("KEYCARD", 0, -12);

                ctx.restore();
            }

            // Draw Helipad Escape Marker
            ctx.save();
            const hx = (window.App && window.App.helipadPos) ? window.App.helipadPos.x : 3350;
            const hy = (window.App && window.App.helipadPos) ? window.App.helipadPos.y : 1200;
            ctx.translate(hx, hy);
            
            // Faint helipad ring
            const activeHelipad = window.App.serverDataStolen;
            ctx.strokeStyle = activeHelipad ? '#10b981' : '#64748b';
            ctx.lineWidth = 4;
            ctx.setLineDash(activeHelipad ? [] : [6, 6]);
            if (activeHelipad) {
                ctx.shadowBlur = 15;
                ctx.shadowColor = '#10b981';
            }
            
            ctx.beginPath();
            ctx.arc(0, 0, 45, 0, Math.PI * 2);
            ctx.stroke();

            // Draw large H letter
            ctx.shadowBlur = 0;
            ctx.fillStyle = activeHelipad ? '#10b981' : '#64748b';
            ctx.font = 'bold 36px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('H', 0, 0);

            // Escape Text label
            ctx.fillStyle = activeHelipad ? '#10b981' : '#64748b';
            ctx.font = 'bold 10px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(activeHelipad ? "ĐIỂM TRỐN THOÁT" : "HELIPAD BẮT BUỘC", 0, -58);
            
            ctx.restore();
        }

        // 4. Draw Street & Traffic Signs (if any exist)
        if (this.signs && this.signs.length > 0) {
            for (const sign of this.signs) {
                const px = sign.x;
                const py = sign.y;
                const r = sign.size || 14;

                ctx.save();

                // Draw Slate Pole
                ctx.strokeStyle = '#64748b'; // Slate gray pole
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px, py + 22);
                ctx.stroke();

                // Draw tiny base plate for the pole
                ctx.fillStyle = '#334155';
                ctx.fillRect(px - 3, py + 21, 6, 2);

                // Setup glowing shadow for retro neon sign aesthetics!
                ctx.shadowBlur = 6;
                ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';

                if (sign.type === 'stop') {
                    // STOP Sign (Red Octagon)
                    ctx.shadowColor = '#ff003c';
                    ctx.beginPath();
                    for (let i = 0; i < 8; i++) {
                        const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
                        const ox = px + r * Math.cos(angle);
                        const oy = py + r * Math.sin(angle);
                        if (i === 0) ctx.moveTo(ox, oy);
                        else ctx.lineTo(ox, oy);
                    }
                    ctx.closePath();
                    ctx.fillStyle = '#ff003c'; // Neon red
                    ctx.fill();
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1.2;
                    ctx.stroke();

                    // Text
                    ctx.fillStyle = '#ffffff';
                    ctx.font = 'bold 8px "Outfit", "Arial", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('STOP', px, py);
                } 
                else if (sign.type === 'speed') {
                    // Speed Limit Sign (White circle with Red border)
                    ctx.shadowColor = '#ff003c';
                    ctx.beginPath();
                    ctx.arc(px, py, r, 0, Math.PI * 2);
                    ctx.fillStyle = '#ffffff';
                    ctx.fill();
                    ctx.strokeStyle = '#ff003c'; // Red border
                    ctx.lineWidth = 2.5;
                    ctx.stroke();

                    // Number Text
                    ctx.fillStyle = '#0f172a';
                    ctx.font = 'bold 9px "Outfit", "Arial", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(sign.text, px, py);
                }
                else if (sign.type === 'turn-left' || sign.type === 'turn-right') {
                    // Directional Turn Sign (Blue circle with white arrow)
                    ctx.shadowColor = '#00f0ff';
                    ctx.beginPath();
                    ctx.arc(px, py, r, 0, Math.PI * 2);
                    ctx.fillStyle = '#00f0ff'; // Cyan base
                    ctx.fill();
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1.2;
                    ctx.stroke();

                    // Draw White Arrow
                    ctx.fillStyle = '#ffffff';
                    ctx.save();
                    ctx.translate(px, py);
                    if (sign.type === 'turn-left') {
                        ctx.rotate(Math.PI); // Rotate 180 deg for left
                    }
                    // Arrow geometry
                    ctx.beginPath();
                    ctx.moveTo(-5, -1.5);
                    ctx.lineTo(1, -1.5);
                    ctx.lineTo(1, -4);
                    ctx.lineTo(6, 0);
                    ctx.lineTo(1, 4);
                    ctx.lineTo(1, 1.5);
                    ctx.lineTo(-5, 1.5);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                }
                else if (sign.type === 'warning') {
                    // Warning Sign (Yellow Triangle pointing UP)
                    ctx.shadowColor = '#ffb703';
                    ctx.beginPath();
                    ctx.moveTo(px, py - r * 1.1);
                    ctx.lineTo(px + r * 1.1, py + r * 0.85);
                    ctx.lineTo(px - r * 1.1, py + r * 0.85);
                    ctx.closePath();
                    ctx.fillStyle = '#ffb703'; // Yellow neon
                    ctx.fill();
                    ctx.strokeStyle = '#0f172a';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    // Exclamation or cross symbol inside
                    ctx.fillStyle = '#0f172a';
                    ctx.font = 'bold 11px "Outfit", "Arial", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(sign.text || '!', px, py + r * 0.15);
                }
                else if (sign.type === 'taxi') {
                    // Taxi Stand Sign (Dark yellow/black rectangular placard)
                    ctx.shadowColor = '#ffb703';
                    const tw = r * 1.3;
                    const th = r * 0.8;
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(px - tw, py - th, tw * 2, th * 2);
                    ctx.strokeStyle = '#ffb703';
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(px - tw, py - th, tw * 2, th * 2);

                    // TAXI text
                    ctx.fillStyle = '#ffb703';
                    ctx.font = 'bold 7px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('TAXI', px, py);
                }

                ctx.restore();
            }
        }

        ctx.restore();
    }

    // JSON export
    exportMapJSON() {
        const data = {
            version: '1.0',
            strokes: this.strokes,
            barriers: this.barriers,
            checkpoints: this.checkpoints,
            startLine: this.startLine,
            playerSpawn: this.playerSpawn,
            aiSpawns: this.aiSpawns
        };
        return JSON.stringify(data);
    }

    // JSON import
    importMapJSON(jsonString) {
        try {
            const data = JSON.parse(jsonString);
            if (!data.strokes || !data.barriers || !data.checkpoints) {
                alert('Mã dữ liệu không hợp lệ!');
                return false;
            }
            this.strokes = data.strokes;
            this.barriers = data.barriers;
            this.checkpoints = data.checkpoints;
            this.startLine = data.startLine;
            this.playerSpawn = data.playerSpawn || { x: 400, y: 300, angle: 0 };
            this.aiSpawns = data.aiSpawns || null;
            
            this.rebuildDisplayCanvas();
            return true;
        } catch(e) {
            alert('Lỗi định dạng JSON: ' + e.message);
            return false;
        }
    }

    // Programmatic Presets Creator
    loadPreset(presetName) {
        // Auto-resize world canvas to match preset dimensions
        if (presetName === 'cybersec_hq') {
            this.resizeWorld(3600, 2400);
        } else {
            this.resizeWorld(2400, 1600);
        }

        this.initializeEmptyMap();
        
        if (presetName === 'oval') {
            // Draw classic Oval Track
            const cx = this.worldWidth / 2;
            const cy = this.worldHeight / 2;
            const rx = 800;
            const ry = 500;
            const roadWidth = 140;

            // Generate strokes programmatically in an oval shape
            const steps = 70;
            for (let i = 0; i <= steps; i++) {
                const theta = (i / steps) * Math.PI * 2;
                const sx = cx + rx * Math.cos(theta);
                const sy = cy + ry * Math.sin(theta);
                this.paintTerrain('road', sx, sy, roadWidth);
            }

            // Outer and Inner Walls (generating line segments along the oval boundaries)
            const wallSteps = 50;
            const outerW = [];
            const innerW = [];
            for (let i = 0; i <= wallSteps; i++) {
                const theta = (i / wallSteps) * Math.PI * 2;
                // Outer ring
                const ox = cx + (rx + roadWidth/2 + 2) * Math.cos(theta);
                const oy = cy + (ry + roadWidth/2 + 2) * Math.sin(theta);
                outerW.push({x: ox, y: oy});

                // Inner ring
                const ix = cx + (rx - roadWidth/2 - 2) * Math.cos(theta);
                const iy = cy + (ry - roadWidth/2 - 2) * Math.sin(theta);
                innerW.push({x: ix, y: iy});
            }

            for (let i = 0; i < wallSteps; i++) {
                this.addBarrier(outerW[i].x, outerW[i].y, outerW[i+1].x, outerW[i+1].y);
                this.addBarrier(innerW[i].x, innerW[i].y, innerW[i+1].x, innerW[i+1].y);
            }

            // Checkpoints in sequence
            const cpCount = 6;
            for (let i = 0; i < cpCount; i++) {
                const theta = (i / cpCount) * Math.PI * 2;
                const cpx = cx + rx * Math.cos(theta);
                const cpy = cy + ry * Math.sin(theta);
                this.addCheckpoint(cpx, cpy, roadWidth * 0.7);
            }

            // Start line at the bottom straight
            const stAngle = 0; // bottom center
            const stx = cx;
            const sty = cy + ry;
            this.setStartLine(stx, sty - roadWidth/2, stx, sty + roadWidth/2);
            
            // Adjust player spawn slightly behind start line
            this.playerSpawn = { x: stx - 50, y: cy + ry, angle: 0 };
        } 
        else if (presetName === 'hairpin') {
            // Complex drift hairpin track
            const roadWidth = 130;
            // Left straight, looping hairpin turn, right curve
            const strokes = [];
            
            // Generate straight path
            for(let x = 300; x < 1200; x += 15) {
                this.paintTerrain('road', x, 400, roadWidth);
            }
            // Hairpin loop
            for(let a = -Math.PI/2; a < Math.PI/2; a += 0.05) {
                const rx = 1200 + 300 * Math.cos(a);
                const ry = 700 + 300 * Math.sin(a);
                this.paintTerrain('road', rx, ry, roadWidth);
            }
            // Lower return road
            for(let x = 1200; x > 400; x -= 15) {
                this.paintTerrain('road', x, 1000, roadWidth);
            }
            // Big sweeping turn back to start
            for(let a = Math.PI/2; a < Math.PI * 1.5; a += 0.05) {
                const rx = 400 + 300 * Math.cos(a);
                const ry = 700 + 300 * Math.sin(a);
                this.paintTerrain('road', rx, ry, roadWidth);
            }

            // Let's add some sand patches in the center of the hairpin to trap drifters
            this.paintTerrain('sand', 1200, 700, 180);
            this.paintTerrain('sand', 400, 700, 150);
            // Some ice patches on the corners for wild sliding
            this.paintTerrain('ice', 1450, 600, 100);
            this.paintTerrain('ice', 180, 800, 90);

            // Generate barriers manually around straight and curved walls
            // To make it simple and extremely solid:
            const traceOuter = (cx, cy, radius, startA, endA) => {
                const w = [];
                for(let a = startA; a <= endA; a += 0.15) {
                    w.push({x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a)});
                }
                return w;
            };

            // Loop 1 walls
            const o1 = traceOuter(1200, 700, 300 + roadWidth/2 + 2, -Math.PI/2, Math.PI/2);
            const i1 = traceOuter(1200, 700, 300 - roadWidth/2 - 2, -Math.PI/2, Math.PI/2);
            // Loop 2 walls
            const o2 = traceOuter(400, 700, 300 + roadWidth/2 + 2, Math.PI/2, Math.PI * 1.5);
            const i2 = traceOuter(400, 700, 300 - roadWidth/2 - 2, Math.PI/2, Math.PI * 1.5);

            for (let i = 0; i < o1.length - 1; i++) this.addBarrier(o1[i].x, o1[i].y, o1[i+1].x, o1[i+1].y);
            for (let i = 0; i < i1.length - 1; i++) this.addBarrier(i1[i].x, i1[i].y, i1[i+1].x, i1[i+1].y);
            for (let i = 0; i < o2.length - 1; i++) this.addBarrier(o2[i].x, o2[i].y, o2[i+1].x, o2[i+1].y);
            for (let i = 0; i < i2.length - 1; i++) this.addBarrier(i2[i].x, i2[i].y, i2[i+1].x, i2[i+1].y);

            // Connect lines
            this.addBarrier(300, 400 - roadWidth/2 - 2, 1200, 400 - roadWidth/2 - 2);
            this.addBarrier(400, 1000 + roadWidth/2 + 2, 1200, 1000 + roadWidth/2 + 2);

            // Add checkpoints
            this.addCheckpoint(700, 400, roadWidth);
            this.addCheckpoint(1400, 700, roadWidth);
            this.addCheckpoint(900, 1000, roadWidth);
            this.addCheckpoint(200, 700, roadWidth);

            // Start line on left straight
            this.setStartLine(500, 400 - roadWidth/2, 500, 400 + roadWidth/2);
            this.playerSpawn = { x: 450, y: 400, angle: 0 };
        } 
        else if (presetName === 'complex') {
            // Advanced Grand Prix Track (incorporates chicanes, sweeps, grass and sand)
            const roadWidth = 120;
            
            const points = [
                {x: 400, y: 300}, {x: 1000, y: 300}, {x: 1300, y: 500},
                {x: 1100, y: 800}, {x: 1600, y: 900}, {x: 1800, y: 1300},
                {x: 1200, y: 1400}, {x: 800, y: 1100}, {x: 500, y: 1300},
                {x: 200, y: 900}, {x: 400, y: 600}
            ];

            // Smooth interpolation to paint road
            const steps = 15;
            for (let i = 0; i < points.length; i++) {
                const curr = points[i];
                const next = points[(i + 1) % points.length];
                for (let j = 0; j < steps; j++) {
                    const t = j / steps;
                    const rx = curr.x + (next.x - curr.x) * t;
                    const ry = curr.y + (next.y - curr.y) * t;
                    this.paintTerrain('road', rx, ry, roadWidth);
                }
            }

            // Draw some grassy textures inside track loops and sand/ice patches on corners
            this.paintTerrain('sand', 1400, 600, 130);
            this.paintTerrain('sand', 1700, 1100, 120);
            this.paintTerrain('ice', 600, 1200, 100);

            // Quick polygon boundaries for GP track
            for (let i = 0; i < points.length; i++) {
                const curr = points[i];
                const next = points[(i + 1) % points.length];

                // Inner and outer offsets
                const dx = next.x - curr.x;
                const dy = next.y - curr.y;
                const len = Math.hypot(dx, dy);
                const nx = (-dy / len) * (roadWidth/2 + 2);
                const ny = (dx / len) * (roadWidth/2 + 2);

                this.addBarrier(curr.x + nx, curr.y + ny, next.x + nx, next.y + ny);
                this.addBarrier(curr.x - nx, curr.y - ny, next.x - nx, next.y - ny);

                // Add checkpoints at corners
                if (i % 2 === 0) {
                    this.addCheckpoint(curr.x, curr.y, roadWidth * 1.1);
                }
            }

            // Start line
            const stX = (points[0].x + points[1].x) / 2;
            const stY = points[0].y;
            this.setStartLine(stX, stY - roadWidth/2, stX, stY + roadWidth/2);
            this.playerSpawn = { x: stX - 60, y: stY, angle: 0 };
        } 
        else if (presetName === 'figure8') {
            // Figure 8 Frozen Tundra Track
            const cx = this.worldWidth / 2;
            const cy = this.worldHeight / 2;
            const rx = 850;
            const ry = 500;
            const roadWidth = 140;

            // 1. Draw Figure-8 track using Gerono Lemniscate
            const steps = 120;
            for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * Math.PI * 2;
                const sx = cx + rx * Math.sin(t);
                const sy = cy + ry * Math.sin(2 * t);
                this.paintTerrain('road', sx, sy, roadWidth);
            }

            // 2. Add some drift Ice patches on the loops and a Sand trap near boundaries
            // Ice on the outer bend of right loop (around t = 0.5 * Math.PI)
            this.paintTerrain('ice', cx + rx * 0.9, cy + ry * 0.5, 140);
            this.paintTerrain('ice', cx + rx, cy, 140);
            this.paintTerrain('ice', cx + rx * 0.9, cy - ry * 0.5, 140);
            
            // Sand trap on the outer bend of left loop (around t = 1.5 * Math.PI)
            this.paintTerrain('sand', cx - rx * 0.9, cy + ry * 0.5, 130);
            this.paintTerrain('sand', cx - rx, cy, 130);
            this.paintTerrain('sand', cx - rx * 0.9, cy - ry * 0.5, 130);

            // 3. Generate Outer and Inner wall segments
            // We trace both loops using the mathematical offset.
            // If any segment is within 165px of the center intersection, we omit it.
            const wallSteps = 90;
            const ring1 = [];
            const ring2 = [];

            for (let i = 0; i <= wallSteps; i++) {
                const t = (i / wallSteps) * Math.PI * 2;
                const sx = cx + rx * Math.sin(t);
                const sy = cy + ry * Math.sin(2 * t);

                const tx = rx * Math.cos(t);
                const ty = 2 * ry * Math.cos(2 * t);
                const len = Math.hypot(tx, ty);
                const nx = -ty / len;
                const ny = tx / len;

                ring1.push({
                    x: sx + nx * (roadWidth / 2 + 3),
                    y: sy + ny * (roadWidth / 2 + 3)
                });
                ring2.push({
                    x: sx - nx * (roadWidth / 2 + 3),
                    y: sy - ny * (roadWidth / 2 + 3)
                });
            }

            // Add wall segments, skipping those in the intersection area
            const centerClearance = 165;
            const addSafeBarrier = (x1, y1, x2, y2) => {
                const d1 = Vec2.dist(x1, y1, cx, cy);
                const d2 = Vec2.dist(x2, y2, cx, cy);
                if (d1 > centerClearance && d2 > centerClearance) {
                    this.addBarrier(x1, y1, x2, y2);
                }
            };

            for (let i = 0; i < wallSteps; i++) {
                addSafeBarrier(ring1[i].x, ring1[i].y, ring1[i+1].x, ring1[i+1].y);
                addSafeBarrier(ring2[i].x, ring2[i].y, ring2[i+1].x, ring2[i+1].y);
            }

            // 4. Sequential Checkpoints
            const cpAngles = [
                0.75 * Math.PI,
                1.0 * Math.PI,
                1.25 * Math.PI,
                1.5 * Math.PI,
                1.75 * Math.PI,
                2.0 * Math.PI,
                0.25 * Math.PI,
                0.5 * Math.PI
            ];

            for (let i = 0; i < cpAngles.length; i++) {
                const t = cpAngles[i];
                const cpx = cx + rx * Math.sin(t);
                const cpy = cy + ry * Math.sin(2 * t);
                this.addCheckpoint(cpx, cpy, roadWidth * 0.85);
            }

            // 5. Start line and Player spawn at t = PI/2 (right apex)
            // Pointing straight UP (angle = -Math.PI / 2)
            const stx = cx + rx * Math.sin(0.5 * Math.PI);
            const sty = cy + ry * Math.sin(Math.PI);
            
            // Set Start line horizontally perpendicular to vertical path
            this.setStartLine(stx + roadWidth / 2, sty, stx - roadWidth / 2, sty);
            this.playerSpawn = { x: stx, y: sty + 50, angle: -Math.PI / 2 };

            // Define perfect spawn points for AI cars behind the player along the curve
            this.aiSpawns = [];
            for (let i = 0; i < 5; i++) {
                const tAI = 0.5 * Math.PI - 0.075 * (i + 1);
                const ax = cx + rx * Math.sin(tAI);
                const ay = cy + ry * Math.sin(2 * tAI);
                
                // Tangent vector direction
                const tx = rx * Math.cos(tAI);
                const ty = 2 * ry * Math.cos(2 * tAI);
                const angle = Math.atan2(ty, tx);
                
                this.aiSpawns.push({ x: ax, y: ay, angle: angle });
            }
        }
        else if (presetName === 'snake') {
            // Winding Serpent Canyon Track (modulated ellipse)
            const cx = this.worldWidth / 2;
            const cy = this.worldHeight / 2;
            const roadWidth = 100; // narrow road width for high difficulty

            // Helper to compute a point on the modulated ellipse
            const getSnakePoint = (t) => {
                const R0_x = 850;
                const R0_y = 520;
                const A = 130;
                const k = 5; // 5 serpentine wiggles

                const Rt_x = R0_x + A * Math.sin(k * t);
                const Rt_y = R0_y + A * Math.sin(k * t);

                const x = cx + Rt_x * Math.cos(t);
                const y = cy + Rt_y * Math.sin(t);

                // Derivatives (tangent vector)
                const dRt = A * k * Math.cos(k * t);
                const dx = dRt * Math.cos(t) - Rt_x * Math.sin(t);
                const dy = dRt * Math.sin(t) + Rt_y * Math.cos(t);

                return { x, y, dx, dy };
            };

            // 1. Draw serpent track road
            const steps = 180;
            for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * Math.PI * 2;
                const pt = getSnakePoint(t);
                this.paintTerrain('road', pt.x, pt.y, roadWidth);
            }

            // 2. Programmatically place Sand traps on the outer curves and Ice on the inner curves
            for (let i = 0; i < 5; i++) {
                // Outer bends (apexes are at k * t = PI/2, 5PI/2, etc.)
                const tOuter = (i * 2 + 0.5) * Math.PI / 5;
                const ptOuter = getSnakePoint(tOuter);
                const lenO = Math.hypot(ptOuter.dx, ptOuter.dy);
                const nxO = -ptOuter.dy / lenO;
                const nyO = ptOuter.dx / lenO;

                // Paint sand traps on the outer shoulders to catch drifting cars
                this.paintTerrain('sand', ptOuter.x + nxO * (roadWidth * 0.95), ptOuter.y + nyO * (roadWidth * 0.95), 115);
                this.paintTerrain('sand', ptOuter.x + nxO * (roadWidth * 1.3), ptOuter.y + nyO * (roadWidth * 1.3), 115);

                // Inner bends (apexes are at k * t = 3PI/2, 7PI/2, etc.)
                const tInner = (i * 2 + 1.5) * Math.PI / 5;
                const ptInner = getSnakePoint(tInner);
                const lenI = Math.hypot(ptInner.dx, ptInner.dy);
                const nxI = -ptInner.dy / lenI;
                const nyI = ptInner.dx / lenI;

                // Paint ice slick hazards on the inner shoulders
                this.paintTerrain('ice', ptInner.x - nxI * (roadWidth * 0.45), ptInner.y - nyI * (roadWidth * 0.45), 75);
            }

            // 3. Generate barriers along the inner and outer paths
            const wallSteps = 150;
            const outerW = [];
            const innerW = [];

            for (let i = 0; i <= wallSteps; i++) {
                const t = (i / wallSteps) * Math.PI * 2;
                const pt = getSnakePoint(t);
                const len = Math.hypot(pt.dx, pt.dy);
                const nx = -pt.dy / len;
                const ny = pt.dx / len;

                outerW.push({
                    x: pt.x + nx * (roadWidth / 2 + 3),
                    y: pt.y + ny * (roadWidth / 2 + 3)
                });
                innerW.push({
                    x: pt.x - nx * (roadWidth / 2 + 3),
                    y: pt.y - ny * (roadWidth / 2 + 3)
                });
            }

            for (let i = 0; i < wallSteps; i++) {
                this.addBarrier(outerW[i].x, outerW[i].y, outerW[i+1].x, outerW[i+1].y);
                this.addBarrier(innerW[i].x, innerW[i].y, innerW[i+1].x, innerW[i+1].y);
            }

            // 4. Set sequential checkpoints (10 checkpoints along the track)
            const cpCount = 10;
            for (let i = 1; i <= cpCount; i++) {
                const t = (i / cpCount) * Math.PI * 2;
                const pt = getSnakePoint(t);
                this.addCheckpoint(pt.x, pt.y, roadWidth * 0.85);
            }

            // 5. Start line at t = 0 (rightmost point)
            const pt0 = getSnakePoint(0);
            const len0 = Math.hypot(pt0.dx, pt0.dy);
            const nx0 = -pt0.dy / len0;
            const ny0 = pt0.dx / len0;

            const stX1 = pt0.x + nx0 * (roadWidth / 2);
            const stY1 = pt0.y + ny0 * (roadWidth / 2);
            const stX2 = pt0.x - nx0 * (roadWidth / 2);
            const stY2 = pt0.y - ny0 * (roadWidth / 2);

            this.setStartLine(stX1, stY1, stX2, stY2);
            
            // Adjust player spawn slightly behind the start line
            const spawnDist = 45;
            const spawnX = pt0.x - (pt0.dx / len0) * spawnDist;
            const spawnY = pt0.y - (pt0.dy / len0) * spawnDist;
            const spawnAngle = Math.atan2(pt0.dy, pt0.dx);
            
            this.playerSpawn = { x: spawnX, y: spawnY, angle: spawnAngle };

            // Define perfect spawn points for AI cars behind the player along the modulated ellipse
            this.aiSpawns = [];
            for (let i = 0; i < 5; i++) {
                const tAI = 2 * Math.PI - 0.08 * (i + 1) - 0.05; // further back from player spawn
                const ptAI = getSnakePoint(tAI);
                const angle = Math.atan2(ptAI.dy, ptAI.dx);
                
                this.aiSpawns.push({ x: ptAI.x, y: ptAI.y, angle: angle });
            }
        }
        else if (presetName === 'city') {
            // Premium City Grid Map with central Roundabout and Traffic Signs
            this.signs = [];

            // 1. Draw Road Grid (Road Terrain)
            const cx = this.worldWidth / 2;
            const cy = this.worldHeight / 2;

            // Horizontal Main Avenue: y = 800, width = 160. From x = 200 to 2200
            for (let x = 200; x <= 2200; x += 15) {
                this.paintTerrain('road', x, 800, 160);
            }

            // Vertical Streets A, B, C: width = 110. From y = 200 to 1400
            // Street A at x = 500
            for (let y = 200; y <= 1400; y += 15) {
                this.paintTerrain('road', 500, y, 110);
            }
            // Street B at x = 1200
            for (let y = 200; y <= 1400; y += 15) {
                this.paintTerrain('road', 1200, y, 110);
            }
            // Street C at x = 1900
            for (let y = 200; y <= 1400; y += 15) {
                this.paintTerrain('road', 1900, y, 110);
            }

            // Horizontal Streets D, E: width = 110. From x = 500 to 1900
            // Street D at y = 400
            for (let x = 500; x <= 1900; x += 15) {
                this.paintTerrain('road', x, 400, 110);
            }
            // Street E at y = 1200
            for (let x = 500; x <= 1900; x += 15) {
                this.paintTerrain('road', x, 1200, 110);
            }

            // Central Roundabout: circle at (1200, 800), radius = 180, width = 120
            const raSteps = 100;
            for (let i = 0; i <= raSteps; i++) {
                const theta = (i / raSteps) * Math.PI * 2;
                const rx = 1200 + 180 * Math.cos(theta);
                const ry = 800 + 180 * Math.sin(theta);
                this.paintTerrain('road', rx, ry, 120);
            }

            // Paint Roundabout Central Grass Island to block driving straight through
            this.paintTerrain('grass', 1200, 800, 190);

            // 2. Setup Solid Barrier Walls for Buildings & Vỉa Hè (City Blocks)
            // Block TL: x from 555 to 1145, y from 455 to 720
            this.addBarrier(555, 455, 1145, 455);
            this.addBarrier(1145, 455, 1145, 720);
            this.addBarrier(1145, 720, 555, 720);
            this.addBarrier(555, 720, 555, 455);

            // Block TR: x from 1255 to 1845, y from 455 to 720
            this.addBarrier(1255, 455, 1845, 455);
            this.addBarrier(1845, 455, 1845, 720);
            this.addBarrier(1845, 720, 1255, 720);
            this.addBarrier(1255, 720, 1255, 455);

            // Block BL: x from 555 to 1145, y from 880 to 1145
            this.addBarrier(555, 880, 1145, 880);
            this.addBarrier(1145, 880, 1145, 1145);
            this.addBarrier(1145, 1145, 555, 1145);
            this.addBarrier(555, 1145, 555, 880);

            // Block BR: x from 1255 to 1845, y from 880 to 1145
            this.addBarrier(1255, 880, 1845, 880);
            this.addBarrier(1845, 880, 1845, 1145);
            this.addBarrier(1845, 1145, 1255, 1145);
            this.addBarrier(1255, 1145, 1255, 880);

            // Roundabout center circular barrier (Central Island)
            const circSteps = 24;
            const cirR = 98; // slightly inside grass to keep visual clean
            for (let i = 0; i < circSteps; i++) {
                const a1 = (i / circSteps) * Math.PI * 2;
                const a2 = ((i + 1) / circSteps) * Math.PI * 2;
                this.addBarrier(
                    1200 + cirR * Math.cos(a1), 800 + cirR * Math.sin(a1),
                    1200 + cirR * Math.cos(a2), 800 + cirR * Math.sin(a2)
                );
            }

            // Outer barriers of the city network (Border walls to prevent driving off map)
            // Top and Bottom road endings
            this.addBarrier(445, 200, 555, 200);
            this.addBarrier(1145, 200, 1255, 200);
            this.addBarrier(1845, 200, 1955, 200);

            this.addBarrier(445, 1400, 555, 1400);
            this.addBarrier(1145, 1400, 1255, 1400);
            this.addBarrier(1845, 1400, 1955, 1400);

            // Main Avenue endings
            this.addBarrier(200, 720, 200, 880);
            this.addBarrier(2200, 720, 2200, 880);

            // Main Avenue side extensions walls
            this.addBarrier(200, 720, 445, 720);
            this.addBarrier(200, 880, 445, 880);
            this.addBarrier(1955, 720, 2200, 720);
            this.addBarrier(1955, 880, 2200, 880);

            // Outer street borders facing outer fields
            // Street A left edge vertical segments
            this.addBarrier(445, 200, 445, 345);
            this.addBarrier(445, 455, 445, 720);
            this.addBarrier(445, 880, 445, 1145);
            this.addBarrier(445, 1255, 445, 1400);

            // Street C right edge vertical segments
            this.addBarrier(1955, 200, 1955, 345);
            this.addBarrier(1955, 455, 1955, 720);
            this.addBarrier(1955, 880, 1955, 1145);
            this.addBarrier(1955, 1255, 1955, 1400);

            // Street D top edge horizontal segments
            this.addBarrier(555, 345, 1145, 345);
            this.addBarrier(1255, 345, 1845, 345);

            // Street E bottom edge horizontal segments
            this.addBarrier(555, 1255, 1145, 1255);
            this.addBarrier(1255, 1255, 1845, 1255);

            // 3. Populate Traffic & Street Signs
            this.signs = [
                // Stop signs
                { x: 420, y: 310, type: 'stop', text: 'STOP' },
                { x: 420, y: 1290, type: 'stop', text: 'STOP' },
                { x: 1980, y: 310, type: 'stop', text: 'STOP' },
                { x: 1980, y: 1290, type: 'stop', text: 'STOP' },

                // Speed limit 50 signs near residential/smaller streets
                { x: 575, y: 360, type: 'speed', text: '50' },
                { x: 1115, y: 365, type: 'speed', text: '50' },
                { x: 1285, y: 365, type: 'speed', text: '50' },
                { x: 1825, y: 360, type: 'speed', text: '50' },
                { x: 575, y: 1230, type: 'speed', text: '50' },
                { x: 1825, y: 1230, type: 'speed', text: '50' },

                // Speed limit 80 signs on Main Avenue (wide speedways)
                { x: 260, y: 760, type: 'speed', text: '80' },
                { x: 1040, y: 755, type: 'speed', text: '80' },
                { x: 1360, y: 845, type: 'speed', text: '80' },
                { x: 2140, y: 840, type: 'speed', text: '80' },

                // Turn Arrows
                { x: 420, y: 470, type: 'turn-right', text: '➔' },
                { x: 1980, y: 470, type: 'turn-left', text: '➔' },
                { x: 420, y: 1130, type: 'turn-right', text: '➔' },
                { x: 1980, y: 1130, type: 'turn-left', text: '➔' },

                // Warnings (Exclamation or crossroad ┼ ahead)
                { x: 1050, y: 795, type: 'warning', text: '┼' }, // Warning roundabout
                { x: 1350, y: 805, type: 'warning', text: '┼' }, // Warning roundabout
                { x: 1200, y: 645, type: 'warning', text: '┼' },
                { x: 1200, y: 955, type: 'warning', text: '┼' },

                // Taxi Stands
                { x: 1200, y: 550, type: 'taxi', text: 'TAXI' },
                { x: 1200, y: 1050, type: 'taxi', text: 'TAXI' },
                { x: 650, y: 760, type: 'taxi', text: 'TAXI' },
                { x: 1750, y: 845, type: 'taxi', text: 'TAXI' }
            ];

            // 4. Set sequential checkpoints (12 checkpoints around the street network)
            this.addCheckpoint(500, 300, 95);   // CP1
            this.addCheckpoint(850, 400, 95);   // CP2
            this.addCheckpoint(1200, 300, 95);  // CP3
            this.addCheckpoint(1550, 400, 95);  // CP4
            this.addCheckpoint(1900, 300, 95);  // CP5
            this.addCheckpoint(1900, 800, 95);  // CP6
            this.addCheckpoint(1900, 1300, 95); // CP7
            this.addCheckpoint(1550, 1200, 95); // CP8
            this.addCheckpoint(1200, 1300, 95); // CP9
            this.addCheckpoint(850, 1200, 95);  // CP10
            this.addCheckpoint(500, 1300, 95);  // CP11
            this.addCheckpoint(500, 800, 95);   // CP12

            // 5. Start Line (On Main Avenue, right straight before roundabout)
            // Horizontal road: set start line vertically perpendicular to it
            // x = 850, y = 800, pointing right (angle = 0)
            this.setStartLine(850, 720, 850, 880);
            this.playerSpawn = { x: 780, y: 800, angle: 0 };

            // Perfect spawn points for AI cars behind the player on Main Avenue
            this.aiSpawns = [];
            for (let i = 0; i < 5; i++) {
                this.aiSpawns.push({ x: 780 - 65 * (i + 1), y: 800, angle: 0 });
            }
        }
        else if (presetName === 'cybersec_hq') {
            // ================================================================
            // "Silent Infiltrator" — CyberSec HQ Skyscraper Mission Map
            // World size: 3600 x 2400  |  Cyberpunk Theme
            //
            // Layout (top-down view):
            //
            //  [TOP WALL] ─────────────────────────────────────────────────────
            //  │  [Phòng Bảo Mật]  [Hành Lang Bắc]   [Vault Máy Chủ]        │
            //  │     Terminal 1     ────────────     Terminal 2 + Laser Gate  │
            //  │         │               │                   │               │
            //  │    [Hành Lang Tây] ─────────────── [Hành Lang Đông]         │
            //  │                    ↕ Hành Lang TT                           │
            //  │  [CỬA VÀO]  ──── [Hành Lang Nam] ──── [Phòng Keycard]  [Helipad] │
            //  │   Spawn ↑                                  KC              │
            //  [BOT WALL] ─────────────────────────────────────────────────────
            // ================================================================
            this.strokes = [];
            this.barriers = [];
            this.checkpoints = [];
            this.signs = [];

            // ── Constants ──────────────────────────────────────────────────
            const W = 3600, H = 2400;
            const pad = 80; // outer wall inset padding

            // Helper: fill a rectangle with road terrain
            const fillRoom = (rx, ry, rw, rh) => {
                const step = 30;
                for (let xi = rx; xi <= rx + rw; xi += step) {
                    for (let yi = ry; yi <= ry + rh; yi += step) {
                        this.paintTerrain('road', xi, yi, step * 1.5);
                    }
                }
            };

            // ── 1. PAINT WALKABLE FLOORS ──────────────────────────────────

            // Entry Zone: bottom-center corridor (cổng vào)
            //   X: 1400–2200, Y: 1900–2300
            fillRoom(1400, 1900, 800, 400);

            // Entry Hallway going up from entry zone
            //   X: 1650–1950, Y: 1300–1900
            fillRoom(1650, 1300, 300, 600);

            // Central Hub (intersection room)
            //   X: 1300–2200, Y: 1050–1350
            fillRoom(1300, 1050, 900, 300);

            // West Corridor
            //   X: 400–1350, Y: 1100–1300
            fillRoom(400, 1100, 950, 200);

            // East Corridor
            //   X: 2150–2900, Y: 1100–1300
            fillRoom(2150, 1100, 750, 200);

            // Security Control Room (West)
            //   X: 200–850, Y: 400–1150
            fillRoom(200, 400, 650, 750);

            // North Corridor (connecting Security Room to Vault)
            //   X: 850–2150, Y: 450–700
            fillRoom(850, 450, 1300, 250);

            // Server Vault Room (East)
            //   X: 2150–2900, Y: 400–1150
            fillRoom(2150, 400, 750, 750);

            // Keycard Storage Room (Bottom Right)
            //   X: 2600–3250, Y: 1050–1700
            fillRoom(2600, 1050, 650, 650);

            // Helipad Room (Far Right)
            //   X: 3050–3500, Y: 950–1450
            fillRoom(3050, 950, 450, 500);

            // Helipad connecting corridor from East exit
            //   X: 2850–3100, Y: 1050–1350
            fillRoom(2850, 1050, 250, 300);


            // ── 2. OUTER BOUNDARY WALLS ────────────────────────────────────
            // Top
            this.addBarrier(pad, pad, W - pad, pad);
            // Bottom (with gap for entry: 1400-2200)
            this.addBarrier(pad, H - pad, 1400, H - pad);          // Bottom-left
            this.addBarrier(2200, H - pad, W - pad, H - pad);      // Bottom-right
            // Left
            this.addBarrier(pad, pad, pad, H - pad);
            // Right
            this.addBarrier(W - pad, pad, W - pad, H - pad);

            // ── 3. ENTRY ZONE WALLS ───────────────────────────────────────
            // Entry zone sides (1400–2200 at Y=H-pad is the open gate)
            this.addBarrier(1400, H - pad, 1400, 1900);  // Left side of entry
            this.addBarrier(2200, H - pad, 2200, 1900);  // Right side of entry
            // Entry zone top wall (with gap for hallway up: 1650-1950)
            this.addBarrier(1400, 1900, 1650, 1900);     // left section
            this.addBarrier(1950, 1900, 2200, 1900);     // right section

            // ── 4. ENTRY HALLWAY WALLS (going north) ─────────────────────
            this.addBarrier(1650, 1300, 1650, 1900);     // Left wall of hallway
            this.addBarrier(1950, 1300, 1950, 1900);     // Right wall of hallway

            // ── 5. CENTRAL HUB WALLS ──────────────────────────────────────
            // Hub is at X:1300-2200, Y:1050-1350
            // North wall (with gap for north corridor: 850-2150)
            this.addBarrier(1300, 1050, 1300, 1100);     // stub left
            this.addBarrier(2200, 1050, 2200, 1100);     // stub right
            // Top edge connects to north corridor (open between 1300–2150)
            // South wall (with gap for entry hallway: 1650-1950)
            this.addBarrier(1300, 1350, 1650, 1350);     // left section
            this.addBarrier(1950, 1350, 2200, 1350);     // right section
            // West wall (connects to west corridor: open at y=1100-1300)
            this.addBarrier(1300, 1050, 1300, 1100);     // (already done)
            this.addBarrier(1300, 1300, 1300, 1350);     // stub bottom
            // East wall (connects to east corridor: open at y=1100-1300)
            this.addBarrier(2200, 1050, 2200, 1100);
            this.addBarrier(2200, 1300, 2200, 1350);

            // ── 6. WEST CORRIDOR WALLS ────────────────────────────────────
            // West corridor: X:400-1350, Y:1100-1300
            this.addBarrier(400, 1100, 1300, 1100);      // North wall
            this.addBarrier(400, 1300, 1300, 1300);      // South wall
            // West end connects to Security Room (open)

            // ── 7. SECURITY CONTROL ROOM WALLS ───────────────────────────
            // Room: X:200-850, Y:400-1150
            // Top wall
            this.addBarrier(200, 400, 900, 400);
            // Left wall (already is outer wall at x=pad)
            // Right wall with door gap to west corridor (y=1100-1200): open at y=1100
            this.addBarrier(900, 400, 900, 1100);
            // Bottom partial wall (connects to west corridor)
            this.addBarrier(200, 1150, 400, 1150);
            // North corridor door (opens at x=750-900 on the north wall, y=400-700)
            // North connection: gap at X:750-900 on top wall section going into north corridor
            // re-split top wall to leave door
            // (already: 200,400 to 900,400 — we need a gap at 750-850)
            // We'll override by removing that segment and re-adding split:
            this.barriers.pop(); // Remove the continuous top wall of security room
            this.addBarrier(200, 400, 750, 400);         // Top-left section
            this.addBarrier(850, 400, 900, 400);         // Top-right section (door gap at 750-850)

            // ── 8. NORTH CORRIDOR WALLS ───────────────────────────────────
            // Corridor: X:850-2150, Y:450-700
            this.addBarrier(850, 450, 2150, 450);        // North wall
            this.addBarrier(850, 700, 2150, 700);        // South wall
            // Left end: opens into Security Room door at (850, 450)-(850, 700)
            // Right end: opens into Vault at (2150, 450)-(2150, 700)

            // ── 9. SERVER VAULT ROOM WALLS ────────────────────────────────
            // Room: X:2150-2900, Y:400-1150
            this.addBarrier(2150, 400, 2900, 400);       // Top
            this.addBarrier(2900, 400, 2900, 1150);      // Right (already outer wall nearby)
            // Bottom wall with gap for east corridor (y=1100-1300):
            this.addBarrier(2150, 1150, 2600, 1150);     // Bottom section (before keycard door)
            // North corridor connection on left (2150, 450-700): open — matches corridor right end

            // ── 10. LASER GATE (Vault access from north corridor) ─────────
            // The laser blocks the passage at the corridor entry to Vault
            // Place it spanning the south end of north corridor entering vault
            const laser = this.addBarrier(2150, 700, 2150, 950);
            laser.isLaser = true;
            laser.isDeactivated = false;
            laser.laserId = "laser_vault";

            // ── 11. EAST CORRIDOR WALLS ────────────────────────────────────
            // Corridor: X:2150-2900, Y:1100-1300 (connects hub → vault → keycard)
            this.addBarrier(2150, 1100, 2600, 1100);     // North wall
            this.addBarrier(2150, 1300, 2600, 1300);     // South wall
            // Vault connection on left (already open)

            // ── 12. KEYCARD STORAGE ROOM ──────────────────────────────────
            // Room: X:2600-3250, Y:1050-1700
            this.addBarrier(2600, 1050, 3250, 1050);     // Top (with gap for east corr: 2600-2900)
            // Override: split top wall
            this.barriers.pop();
            this.addBarrier(2900, 1050, 3250, 1050);     // Top-right (door gap 2600-2900)
            this.addBarrier(3250, 1050, 3250, 1700);     // Right
            this.addBarrier(2600, 1700, 3250, 1700);     // Bottom
            this.addBarrier(2600, 1300, 2600, 1700);     // Left-lower part (below east corr)

            // ── 13. HELIPAD CONNECTING CORRIDOR ───────────────────────────
            // Corridor: X:2850-3100, Y:1050-1350
            // (passthrough from keycard room top into helipad)
            // Top wall already done, just need side walls
            this.addBarrier(3050, 950, 3050, 1100);      // Left wall stub
            this.addBarrier(3050, 950, 3500, 950);       // Helipad room north wall
            this.addBarrier(3500, 950, 3500, 1450);      // Helipad room right wall
            this.addBarrier(3050, 1450, 3500, 1450);     // Helipad room south wall

            // ── 14. GUARD PATROL CHECKPOINTS ─────────────────────────────
            this.addCheckpoint(550, 700, 50);    // Guard 1: Security Room patrol A
            this.addCheckpoint(550, 1000, 50);   // Guard 1: Security Room patrol B
            this.addCheckpoint(1400, 575, 50);   // Guard 2: North Corridor patrol A
            this.addCheckpoint(1900, 575, 50);   // Guard 2: North Corridor patrol B
            this.addCheckpoint(2500, 700, 50);   // Guard 3: Vault patrol A
            this.addCheckpoint(2700, 900, 50);   // Guard 3: Vault patrol B
            this.addCheckpoint(2900, 1350, 50);  // Guard 4: Keycard patrol A
            this.addCheckpoint(3100, 1500, 50);  // Guard 4: Keycard/Helipad patrol B

            // ── 15. PLAYER SPAWN ──────────────────────────────────────────
            // Spawn at entry zone center-bottom, facing up (angle = -PI/2)
            this.playerSpawn = { x: 1800, y: 2200, angle: -Math.PI / 2 };

            // ── 16. AI GUARD SPAWNS ───────────────────────────────────────
            this.aiSpawns = [
                { x: 550, y: 750,  angle: 0 },             // Guard 1: Security Room
                { x: 1400, y: 575, angle: 0 },             // Guard 2: North Corridor
                { x: 2550, y: 700, angle: Math.PI },       // Guard 3: Server Vault
                { x: 2900, y: 1350, angle: -Math.PI/2 },  // Guard 4: Keycard Room
            ];

            // ── 17. STEALTH INTERACTABLES ─────────────────────────────────
            window.App.terminals = [
                {
                    x: 500, y: 500,
                    name: "Trung Tâm Điều Khiển",
                    hacked: false,
                    type: "laser",
                    targetId: "laser_vault"
                },
                {
                    x: 2600, y: 550,
                    name: "Máy Chủ CyberSec HQ",
                    hacked: false,
                    type: "data",
                    targetId: "objective"
                }
            ];

            window.App.keycard = {
                x: 2900, y: 1400,
                collected: false
            };

            window.App.helipadPos = { x: 3270, y: 1200 };

            window.App.alertLevel = 0;
            window.App.missionComplete = false;
            window.App.serverDataStolen = false;
        }

        // Always reload the visual canvas to display the preset track!
        this.rebuildDisplayCanvas();
    }
}

window.TrackEditor = TrackEditor;
