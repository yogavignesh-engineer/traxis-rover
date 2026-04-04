import React, { useEffect, useRef, useState, useCallback } from 'react';

export default function FollowMeAI({ streamUrl, socket, aiEnabled, telemetry }) {
    const imgRef = useRef(null);
    const canvasRef = useRef(null);
    const [model, setModel] = useState(null);
    const [status, setStatus] = useState("LOADING NEURAL NET...");

    // 🎯 Tactical Memory
    const lastCommand = useRef('STOP');
    const lastCommandTime = useRef(0); // 🦇 BUG FIX: Throttle Injector
    const currentHumans = useRef([]); // Stores all humans in current frame
    const [lockedTarget, setLockedTarget] = useState(null); // Stores {x, y} center of our target
    const lockedTargetRef = useRef(null); // 🛡️ PERF FIX: Ref mirror to avoid setState in rAF loop
    const statusRef = useRef("LOADING NEURAL NET..."); // 🛡️ PERF FIX: Ref-based status to throttle React updates

    // 🛡️ PERF FIX: Only trigger React re-render when status string actually changes
    const updateStatus = useCallback((newStatus) => {
        if (statusRef.current !== newStatus) {
            statusRef.current = newStatus;
            setStatus(newStatus);
        }
    }, []);

    // 🛡️ PERF FIX: Update target ref first (for rAF loop), then batch React state
    const updateLockedTarget = useCallback((target) => {
        lockedTargetRef.current = target;
        setLockedTarget(target);
    }, []);
    // 1. AI Model — disabled (not rendered in current UI flow)
    // Uncomment and ensure FollowMeAI is imported to enable:
    // useEffect(() => {
    //     import('@tensorflow-models/coco-ssd').then(({ default: cocoSsd }) => {
    //         cocoSsd.load().then((loadedModel) => {
    //             setModel(loadedModel);
    //             updateStatus("SENTRY MODE: SELECT TARGET");
    //         });
    //     });
    // }, [updateStatus]);

    // 2. Click Handler for Manual Locking
    const handleCanvasClick = useCallback((e) => {
        if (!canvasRef.current || currentHumans.current.length === 0) return;

        // Get exact mouse coordinates on the scaled canvas
        const rect = canvasRef.current.getBoundingClientRect();
        const scaleX = canvasRef.current.width / rect.width;
        const scaleY = canvasRef.current.height / rect.height;

        const clickX = (e.clientX - rect.left) * scaleX;
        const clickY = (e.clientY - rect.top) * scaleY;

        // Find which human box the user clicked inside
        const clickedHuman = currentHumans.current.find(h => {
            const [hx, hy, hw, hh] = h.bbox;
            return clickX >= hx && clickX <= hx + hw && clickY >= hy && clickY <= hy + hh;
        });

        if (clickedHuman) {
            const [x, y, w, h] = clickedHuman.bbox;
            updateLockedTarget({ centerX: x + w / 2, centerY: y + h / 2 });
            updateStatus("TARGET ACQUIRED");
            console.log("🎯 [AI] Target Locked manually.");
        } else {
            // If clicked empty space, unlock
            updateLockedTarget(null);
            updateStatus("SENTRY MODE: SELECT TARGET");
            if (lastCommand.current !== 'STOP') {
                socket.emit('command', { type: 'STOP' });
                lastCommand.current = 'STOP';
                lastCommandTime.current = Date.now();
            }
        }
    }, [socket, updateLockedTarget, updateStatus]);

    // 3. The Main AI Tracking Loop
    useEffect(() => {
        if (!aiEnabled || !model || !imgRef.current || !canvasRef.current) return;

        let animationId;
        let isMounted = true;
        let detectionRunning = false;

        const detectFrame = async () => {
            if (!isMounted || detectionRunning || !canvasRef.current) return;
            detectionRunning = true;

            const img = imgRef.current;
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');

            // Guard: skip if image not loaded yet (no valid dimensions)
            if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) {
                detectionRunning = false;
                animationId = requestAnimationFrame(detectFrame);
                return;
            }

            if (img.width > 0 && img.height > 0) {
                canvas.width = img.width;
                canvas.height = img.height;
            }

            let predictions = [];
            try {
                predictions = await model.detect(img);
            } catch {
                // model.detect only accepts HTMLImageElement or HTMLVideoElement
                detectionRunning = false;
                animationId = requestAnimationFrame(detectFrame);
                return;
            }

            if (!isMounted || !canvasRef.current) { detectionRunning = false; return; }

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const humans = predictions.filter(p => p.class === "person");
            currentHumans.current = humans; // Save for the click handler

            if (humans.length > 0) {

                // 🛡️ SENTRY MODE: No target locked yet
                if (!lockedTarget) {
                    humans.forEach(h => {
                        const [x, y, w, hBox] = h.bbox;
                        ctx.strokeStyle = '#FFB000'; // Yellow Sentry Boxes
                        ctx.lineWidth = 2;
                        ctx.strokeRect(x, y, w, hBox);
                        ctx.fillStyle = '#FFB000';
                        ctx.font = '12px Orbitron';
                        ctx.fillText(`HUMAN ${(h.score * 100).toFixed(0)}%`, x, y > 15 ? y - 5 : 15);
                    });

                    // Ensure rover is stopped
                    if (lastCommand.current !== 'STOP') {
                        socket.emit('command', { type: 'STOP' });
                        lastCommand.current = 'STOP';
                        lastCommandTime.current = Date.now();
                    }
                }

                // 🎯 PURSUIT MODE: Target is locked
                else {
                    // Find the human closest to our last locked coordinates (Euclidean Distance)
                    let closestHuman = null;
                    let minDistance = Infinity;

                    humans.forEach(h => {
                        const [x, y, w, hBox] = h.bbox;
                        const hCenterX = x + w / 2;
                        const hCenterY = y + hBox / 2;

                        // Pythagorean theorem to find distance
                        const dist = Math.sqrt(Math.pow(hCenterX - lockedTarget.centerX, 2) + Math.pow(hCenterY - lockedTarget.centerY, 2));

                        if (dist < minDistance) {
                            minDistance = dist;
                            closestHuman = h;
                        }
                    });

                    // Draw unselected humans in Yellow
                    humans.forEach(h => {
                        if (h !== closestHuman) {
                            const [x, y, w, hBox] = h.bbox;
                            ctx.strokeStyle = '#FFB000'; // Yellow
                            ctx.lineWidth = 2;
                            ctx.strokeRect(x, y, w, hBox);
                        }
                    });

                    // Draw the LOCKED target in glowing Cyan
                    if (closestHuman) {
                        const [x, y, width, height] = closestHuman.bbox;
                        const centerX = x + width / 2;
                        const centerY = y + height / 2;

                        // Update lock coordinates for the next frame so we don't lose them when they walk
                        // 🛡️ PERF FIX: Write to ref (no React re-render), batch React state outside rAF
                        lockedTargetRef.current = { centerX, centerY };

                        ctx.strokeStyle = '#FF003C'; // Tactical Red
                        ctx.lineWidth = 3;
                        ctx.strokeRect(x, y, width, height);
                        ctx.fillStyle = '#FF003C'; // Tactical Red
                        ctx.font = '14px Orbitron';
                        ctx.fillText(`🎯 LOCKED TARGET`, x, y > 20 ? y - 5 : 20);

                        // --- KINEMATICS: Drive to the Locked Target ---
                        let newCommand = 'STOP';

                        if (centerX < (canvas.width / 2) - 80) {
                            newCommand = 'LEFT';
                            statusRef.current = "TRACKING LEFT";
                        } else if (centerX > (canvas.width / 2) + 80) {
                            newCommand = 'RIGHT';
                            statusRef.current = "TRACKING RIGHT";
                        } else {
                            if (width > 300) {
                                newCommand = 'STOP';
                                statusRef.current = "HOLDING DISTANCE";
                            } else if (width < 200) {
                                newCommand = 'FORWARD';
                                statusRef.current = "PURSUING TARGET";
                            } else {
                                newCommand = 'STOP';
                                statusRef.current = "TARGET IN RANGE";
                            }
                        }

                        // 🦇 BUG FIX: The Throttle Injector
                        // Even if the command is the same, send it every 300ms to keep the firmware Dead-Man's switch alive
                        const now = Date.now();
                        if (newCommand !== lastCommand.current || now - lastCommandTime.current > 300) {
                            socket.emit('command', { type: newCommand, speed: 200 });
                            lastCommand.current = newCommand;
                            lastCommandTime.current = now;
                        }
                    }
                }
            } else {
                // No humans found at all
                statusRef.current = lockedTargetRef.current ? "TARGET LOST... SCANNING" : "SCANNING FOR TARGETS";
                if (lastCommand.current !== 'STOP') {
                    socket.emit('command', { type: 'STOP' });
                    lastCommand.current = 'STOP';
                    lastCommandTime.current = Date.now();
                }
            }

            animationId = requestAnimationFrame(detectFrame);
        };

        detectFrame();

        // 🛡️ PERF FIX: Sync ref-based status to React state at 4Hz (not 30+Hz)
        const statusSyncInterval = setInterval(() => {
            setStatus(prev => prev !== statusRef.current ? statusRef.current : prev);
            setLockedTarget(prev => {
                const refVal = lockedTargetRef.current;
                if (!refVal && !prev) return prev;
                if (!refVal || !prev) return refVal;
                if (refVal.centerX === prev.centerX && refVal.centerY === prev.centerY) return prev;
                return refVal;
            });
        }, 250);

        return () => {
            isMounted = false; // 🛡️ TRIGGER KILL SWITCH ON UNMOUNT
            if (animationId) cancelAnimationFrame(animationId);
            clearInterval(statusSyncInterval);
        };
    }, [aiEnabled, model, socket]);

    return (
        <div className="relative w-full max-w-[640px] rounded-2xl overflow-hidden border-2 border-[#00E5FF]/30 shadow-[0_0_30px_rgba(0,229,255,0.15)] group cursor-crosshair">

            <img
                ref={imgRef}
                src={streamUrl}
                crossOrigin="anonymous"
                className="w-full h-auto pointer-events-none"
                alt="Rover Feed"
            />

            <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="absolute top-0 left-0 w-full h-full"
            />

            {/* HUD Status Bar */}
            <div className="absolute top-0 left-0 right-0 bg-black/60 backdrop-blur-sm p-2 flex justify-between items-center border-b border-[#00E5FF]/30 pointer-events-none z-10">
                <div className="flex items-center gap-2">
                    <div className={`w-3 h-3 rounded-full ${lockedTarget ? 'bg-[#FF003C] animate-pulse shadow-[0_0_10px_#FF003C]' : 'bg-[#FFB000]'}`} />
                    <span className={`font-display text-xs tracking-widest font-bold ${lockedTarget ? 'text-[#FF003C]' : 'text-[#FFB000]'}`}>
                        {aiEnabled ? status : 'AUTONOMOUS AI OFFLINE'}
                    </span>
                </div>

                {/* Un-lock button */}
                {lockedTarget && (
                    <button
                        onClick={() => setLockedTarget(null)}
                        className="text-[10px] text-[#FF003C] border border-[#FF003C]/50 px-2 py-1 rounded font-display tracking-widest pointer-events-auto hover:bg-[#FF003C]/20"
                    >
                        DROP TARGET
                    </button>
                )}
            </div>

            {/* 🛑 PREDATOR DRONE OPTICS HUD */}
            <div className={`absolute inset-0 pointer-events-none transition-all duration-100 ${telemetry && telemetry.signal !== undefined && telemetry.signal < 30 ? 'video-glitch' : ''}`}>
                {/* REC Indicator */}
                <div className="absolute top-10 left-4 flex items-center gap-2">
                    <div className="w-3 h-3 bg-[#FF003C] rounded-full animate-pulse shadow-[0_0_10px_#FF003C]"></div>
                    <span className="text-[#FF003C] font-display font-bold tracking-widest text-sm drop-shadow-md">REC</span>
                </div>

                {/* Scope Crosshairs */}
                <div className="absolute inset-0 flex items-center justify-center opacity-70">
                    <div className="w-[80%] h-[80%] border-2 border-[#00E5FF]/20 rounded-full flex items-center justify-center relative">
                        {/* Center Dot */}
                        <div className="w-1.5 h-1.5 bg-[#00E5FF] shadow-[0_0_10px_#00E5FF] rounded-full" />

                        {/* Crosshair Lines */}
                        <div className="absolute w-full h-[1px] bg-gradient-to-r from-transparent via-[#00E5FF]/40 to-transparent" />
                        <div className="absolute h-full w-[1px] bg-gradient-to-b from-transparent via-[#00E5FF]/40 to-transparent" />

                        {/* Target Box brackets */}
                        <div className="absolute top-1/4 left-1/4 w-4 h-4 border-t-2 border-l-2 border-[#00E5FF]/60" />
                        <div className="absolute top-1/4 right-1/4 w-4 h-4 border-t-2 border-r-2 border-[#00E5FF]/60" />
                        <div className="absolute bottom-1/4 left-1/4 w-4 h-4 border-b-2 border-l-2 border-[#00E5FF]/60" />
                        <div className="absolute bottom-1/4 right-1/4 w-4 h-4 border-b-2 border-r-2 border-[#00E5FF]/60" />
                    </div>
                </div>

                {/* Rolling Numbers (Fake Data for aesthetics, plus real GPS if available) */}
                <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col items-end gap-1 px-2">
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-80">FL: {telemetry?.focalLength || 234}MM</span>
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-80">EXP: +{telemetry?.exposure?.toFixed(2) || '0.00'}</span>
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-80">ISO: {telemetry?.iso || 3200}</span>
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-80">AZ: {telemetry?.heading || 0}°</span>
                </div>

                <div className="absolute left-4 bottom-4 flex flex-col gap-1 px-2 border-l-2 border-[#00E5FF]/40 pl-2 bg-black/20 backdrop-blur-sm rounded-r-md">
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-90 font-bold">LAT: {telemetry?.lat?.toFixed(5) || '0.00000'}</span>
                    <span className="text-[#00E5FF] font-mono text-[10px] tracking-wider opacity-90 font-bold">LNG: {telemetry?.lng?.toFixed(5) || '0.00000'}</span>
                    <span className="text-[#FF003C] font-mono text-[10px] tracking-wider animate-pulse opacity-100 pt-1 font-bold">SYS.WARLOCK.ACTIVE</span>
                </div>
            </div>
        </div>
    );
}
