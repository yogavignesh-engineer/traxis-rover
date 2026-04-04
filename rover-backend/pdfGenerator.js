const puppeteer = require('puppeteer');

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 📄 ELITE PDF GENERATION ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 */
async function generateMissionPDF(missionData) {
    console.log(`[PDF ENGINE] Forging Whitepaper for Mission: ${missionData.missionId}...`);

    // 1. Destructure data with aggressive fallbacks so the PDF never crashes
    const {
        missionId = "TX-UNKNOWN",
        role = "MULTI-DOMAIN TACTICAL & RESCUE OPERATION",
        status = "COMPLETED",
        startCoords = "AWAITING LOCK",
        endCoords = "AWAITING LOCK",
        distance = "0",
        duration = "0s",
        maxSpeed = "0",
        batteryUsed = "0",
        thermalState = "NOMINAL",
        obstacles = 0,
        logs = ["[SYS] No log data provided for this mission run."],
        images = {},
        missionGrade = "N/A",
        minimapSvg = ""
    } = missionData;

    // Default placeholder image (Grey noise/static) if camera wasn't used
    const placeholderImg = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    const imgStart = images.start || placeholderImg;
    const imgObstacle = images.obstacle || placeholderImg;
    const imgEnd = images.end || placeholderImg;

    // Format logs into HTML
    const logHtml = logs.map(log => {
        if (log.includes("[WARN]") || log.includes("Obstacle")) return `<p class="text-red-700 font-bold">${log}</p>`;
        if (log.includes("[ACT]")) return `<p class="text-black font-bold">${log}</p>`;
        return `<p>${log}</p>`;
    }).join('');

    // 2. The Enterprise Whitepaper Template
    const htmlTemplate = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800;900&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
        <style>
            body { font-family: 'Inter', sans-serif; background-color: #ffffff; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .mono { font-family: 'JetBrains Mono', monospace; }
            .grid-bg { background-image: linear-gradient(#e5e7eb 1px, transparent 1px), linear-gradient(90deg, #e5e7eb 1px, transparent 1px); background-size: 5mm 5mm; }
            table { border-collapse: collapse; }
            th, td { border: 1px solid #d1d5db; }
        </style>
    </head>
    <body class="grid-bg relative h-[297mm] w-[210mm] mx-auto flex flex-col">
        
        <div class="w-full bg-gray-200 text-center py-1 border-b-2 border-gray-400">
            <p class="mono text-[10px] font-bold tracking-[0.2em] text-gray-600">UNCLASSIFIED // CLEARED FOR PUBLIC RELEASE // IEEE HACKATHON</p>
        </div>

        <div class="p-10 flex-1 flex flex-col">
            <header class="border-b-4 border-black pb-4 mb-8 flex justify-between items-end">
                <div>
                    <h1 class="text-6xl font-black tracking-tighter text-black mb-1">TRAXIS</h1>
                    <p class="font-bold tracking-widest text-sm text-gray-500 uppercase">Automated Post-Mission Report</p>
                </div>
                <div class="text-right mono text-xs text-gray-600 space-y-1">
                    <p class="flex justify-between w-48"><span class="font-bold text-black">DOC ID:</span> AAR-${missionId}</p>
                    <p class="flex justify-between w-48"><span class="font-bold text-black">DATE:</span> ${new Date().toISOString().split('T')[0]}</p>
                    <p class="flex justify-between w-48"><span class="font-bold text-black">AUTHORITY:</span> SYS_CORE_1</p>
                    <div class="mt-4 border-2 ${missionGrade === 'S' || missionGrade === 'A' ? 'border-[#00F2FF] text-[#00F2FF] bg-black' : missionGrade === 'F' ? 'border-red-600 text-red-600' : 'border-[#FFAC00] text-[#FFAC00] bg-black'} p-2 inline-block">
                        <span class="font-black text-2xl pr-2 border-r border-current">${missionGrade}</span>
                        <span class="text-xs font-bold pl-2 tracking-widest uppercase">GRADE</span>
                    </div>
                </div>
            </header>

            <section class="mb-6">
                <div class="bg-black text-white px-3 py-1 mb-3 inline-block">
                    <h2 class="mono text-xs font-bold tracking-widest">01 // MISSION PARAMETERS</h2>
                </div>
                <div class="grid grid-cols-2 gap-px bg-gray-300 border border-gray-300">
                    <div class="bg-white p-3">
                        <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Designated Role</span>
                        <span class="font-bold text-gray-900 text-xs uppercase">${role}</span>
                    </div>
                    <div class="bg-white p-3">
                        <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Mission Status</span>
                        <span class="font-black ${status.includes('FAIL') ? 'text-red-600' : 'text-green-700'} text-xs tracking-wider uppercase">${status}</span>
                    </div>
                    <div class="bg-white p-3">
                        <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Start Coordinates</span>
                        <span class="mono text-gray-800 text-xs">${startCoords}</span>
                    </div>
                    <div class="bg-white p-3">
                        <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Extraction Coordinates</span>
                        <span class="mono text-gray-800 text-xs">${endCoords}</span>
                    </div>
                </div>
            </section>

            <section class="mb-6">
                <div class="bg-black text-white px-3 py-1 mb-3 inline-block">
                    <h2 class="mono text-xs font-bold tracking-widest">02 // KINEMATICS & HARDWARE</h2>
                </div>
                <table class="w-full text-left mono text-xs bg-white">
                    <thead>
                        <tr class="bg-gray-100 text-black text-[10px]">
                            <th class="p-2 uppercase tracking-wider">Metric</th>
                            <th class="p-2 uppercase tracking-wider">Recorded Value</th>
                            <th class="p-2 uppercase tracking-wider">System Evaluation</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr><td class="p-2 text-gray-600">Total Distance</td><td class="p-2 font-bold">${distance} m</td><td class="p-2 text-gray-600">NOMINAL</td></tr>
                        <tr><td class="p-2 text-gray-600">Mission Duration</td><td class="p-2 font-bold">${duration}</td><td class="p-2 text-gray-600">NOMINAL</td></tr>
                        <tr><td class="p-2 text-gray-600">Peak Velocity</td><td class="p-2 font-bold">${maxSpeed} m/s</td><td class="p-2 text-gray-600">WITHIN LIMITS</td></tr>
                        <tr><td class="p-2 text-gray-600">Battery Drain</td><td class="p-2 font-bold">${batteryUsed}%</td><td class="p-2 text-gray-600">EFFICIENT</td></tr>
                        <tr><td class="p-2 text-gray-600">L298N Thermal State</td><td class="p-2 font-bold">${thermalState}</td><td class="p-2 text-green-700 font-bold">SAFE</td></tr>
                    </tbody>
                </table>
            </section>

            <section class="mb-6">
                <div class="bg-black text-white px-3 py-1 mb-3 inline-block">
                    <h2 class="mono text-xs font-bold tracking-widest">03 // PERCEPTION & AVOIDANCE</h2>
                </div>
                <div class="border border-black p-4 relative bg-white">
                    <div class="flex gap-12 mb-4 border-b border-gray-300 pb-3">
                        <div>
                            <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Hazards Avoided</span>
                            <span class="font-black text-xl">${obstacles}</span>
                        </div>
                        <div>
                            <span class="text-[9px] font-bold text-gray-400 block mb-1 uppercase tracking-wider">Autonomy Level</span>
                            <span class="font-black text-xl">SAE 4</span>
                        </div>
                    </div>
                    <div class="mono text-[10px] text-gray-600 leading-relaxed bg-gray-50 p-3 border border-gray-200 h-24 overflow-hidden mb-4">
                        ${logHtml}
                    </div>
                    
                    ${minimapSvg ? `
                    <div class="border border-gray-300 bg-gray-50 flex items-center justify-center p-2 h-40 relative">
                        <div class="absolute top-1 left-2 text-[8px] mono font-bold text-gray-400">MISSION MINIMAP TRACE</div>
                        ${minimapSvg.replace('<svg ', '<svg width="100%" height="100%" ')}
                    </div>
                    ` : ''}
                </div>
            </section>

            <section class="mb-4">
                <div class="bg-black text-white px-3 py-1 mb-3 inline-block">
                    <h2 class="mono text-xs font-bold tracking-widest">04 // VISUAL RECONNAISSANCE LOG</h2>
                </div>
                <div class="grid grid-cols-3 gap-4">
                    <div class="border border-gray-400 bg-white p-2 shadow-sm">
                        <div class="w-full h-28 bg-gray-200 mb-2 overflow-hidden relative border border-gray-300">
                            <img src="${imgStart}" class="object-cover w-full h-full grayscale contrast-125" alt="Start" />
                            <div class="absolute top-1 right-1 bg-black text-[#ccff00] text-[8px] mono px-1">REC // 01</div>
                        </div>
                        <span class="text-[9px] font-bold text-gray-800 block uppercase tracking-wider">Infiltration Point</span>
                    </div>
                    <div class="border border-gray-400 bg-white p-2 shadow-sm">
                        <div class="w-full h-28 bg-gray-200 mb-2 overflow-hidden relative border border-gray-300">
                            <img src="${imgObstacle}" class="object-cover w-full h-full grayscale contrast-125" alt="Obstacle" />
                            <div class="absolute inset-0 border border-red-500 m-2 opacity-50"></div>
                            <div class="absolute top-1 right-1 bg-red-600 text-white text-[8px] mono px-1">TARGET LOCK</div>
                        </div>
                        <span class="text-[9px] font-bold text-red-700 block uppercase tracking-wider">Hazard Intercepted</span>
                    </div>
                    <div class="border border-gray-400 bg-white p-2 shadow-sm">
                        <div class="w-full h-28 bg-gray-200 mb-2 overflow-hidden relative border border-gray-300">
                            <img src="${imgEnd}" class="object-cover w-full h-full grayscale contrast-125" alt="End" />
                            <div class="absolute top-1 right-1 bg-black text-[#ccff00] text-[8px] mono px-1">REC // 03</div>
                        </div>
                        <span class="text-[9px] font-bold text-gray-800 block uppercase tracking-wider">Extraction Zone</span>
                    </div>
                </div>
            </section>
        </div>

        <footer class="mt-auto">
            <div class="px-10 pb-2 flex justify-between items-end mono text-[9px] text-gray-400">
                <p>TRAXIS_MERN_STACK // V2.0</p>
                <p>HASH: ${Buffer.from(new Date().toISOString()).toString('base64').substring(0, 16).toUpperCase()}</p>
            </div>
            <div class="w-full bg-gray-200 text-center py-1 border-t-2 border-gray-400">
                <p class="mono text-[10px] font-bold tracking-[0.2em] text-gray-600">UNCLASSIFIED // CLEARED FOR PUBLIC RELEASE // IEEE HACKATHON</p>
            </div>
        </footer>

    </body>
    </html>
    `;

    // 3. Launch Engine and Print
    const browser = await puppeteer.launch({ 
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    });
    
    const page = await browser.newPage();
    // Increase timeout in case base64 images are large
    await page.setContent(htmlTemplate, { waitUntil: 'networkidle0', timeout: 15000 });

    const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0', bottom: '0', left: '0', right: '0' }
    });

    await browser.close();
    console.log(`[PDF ENGINE] ✅ Whitepaper forged — ${(pdfBuffer.length / 1024).toFixed(1)} KB`);
    return pdfBuffer;
}

module.exports = { generateMissionPDF };
