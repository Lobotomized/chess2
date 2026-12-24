// Map Visuals Logic
// Handles the rendering and interaction of the Grand Map Modal


// --- Map Modal ---
function showMapModal() {
    // Clear the game canvas so we don't see a "ghost" game behind the modal
    const canvas = document.getElementById('canvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    if (typeof grandMap === 'undefined') return;
    
    let modal = document.getElementById('mapDialog');
    if (!modal) return;
    
    const grid = document.getElementById('mapGrid');
    const container = document.getElementById('mapContainer');
    
    // Clear existing
    grid.innerHTML = '';
    
    // Update Resource Displays
    const foodDisplay = document.getElementById('mapFoodDisplay');
    if (foodDisplay && typeof rpgState !== 'undefined') {
        foodDisplay.innerText = rpgState.food;
    }
    const goldDisplay = document.getElementById('mapGoldDisplay');
    if (goldDisplay && typeof rpgState !== 'undefined') {
        goldDisplay.innerText = rpgState.gold || 0;
    }
    const kingLevelDisplay = document.getElementById('mapKingLevelDisplay');
    if (kingLevelDisplay && typeof rpgState !== 'undefined') {
        kingLevelDisplay.innerText = rpgState.kingLevel || 1;
        // Add tooltip for active skills
        if (rpgState.activeSkills && rpgState.activeSkills.length > 0) {
            kingLevelDisplay.parentElement.title = "Active Skills: " + rpgState.activeSkills.map(s => {
                const sName = typeof s === 'string' ? s : s.name;
                const sLevel = typeof s === 'string' ? 1 : s.level;
                return `${sName} (Lvl ${sLevel})`;
            }).join(', ');
            kingLevelDisplay.parentElement.style.cursor = 'help';
        }
    }
    const kingExpDisplay = document.getElementById('mapKingExpDisplay');
    const kingNextExpDisplay = document.getElementById('mapKingNextExpDisplay');
    if (kingExpDisplay && typeof rpgState !== 'undefined') {
        kingExpDisplay.innerText = Math.floor(rpgState.kingExp || 0);
    }
    if (kingNextExpDisplay && typeof rpgState !== 'undefined' && typeof KING_EXP_THRESHOLDS !== 'undefined') {
        const nextThreshold = rpgState.kingLevel < rpgState.maxKingLevel ? KING_EXP_THRESHOLDS[rpgState.kingLevel] : 'Max';
        kingNextExpDisplay.innerText = nextThreshold;
    }
    
    // Inject or Update Styles
    let style = document.getElementById('mapVisualsStyles');
    if (!style) {
        style = document.createElement('style');
        style.id = 'mapVisualsStyles';
        document.head.appendChild(style);
    }
    
    style.innerHTML = `
        .map-cell {
            width: 240px;
            height: 240px;
            border: 1px solid #4e342e;
            background-color: #d7ccc8;
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: center;
            cursor: pointer;
            transition: all 0.4s ease-out;
            border-radius: 0px;
            overflow: hidden;
            box-shadow: 
                0 15px 25px rgba(0,0,0,0.4), 
                inset 0 0 50px rgba(0,0,0,0.1),
                inset 0 2px 0 rgba(255,255,255,0.4);
            margin: 0px;
            padding: 0px;
            box-sizing: border-box;
        }
        
        /* The Fire Effect Container */
        .map-cell .fire-container {
            position: absolute;
            top: 25px; /* Shift to top right */
            right: 25px; /* Shift to top right */
            width: 40px; /* Make the container much smaller */
            height: 40px;
            pointer-events: none;
            z-index: 5;
            opacity: 0;
            transition: opacity 0.3s ease-in;
            mix-blend-mode: screen;
            display: flex;
            justify-content: center;
            align-items: center;
        }

        /* Base Glow */
        .map-cell .fire-container::before {
            content: '';
            position: absolute;
            width: 0px;
            height: 0px;
            background: radial-gradient(circle, rgba(255, 140, 0, 0.7) 0%, rgba(255, 69, 0, 0.4) 30%, rgba(139, 0, 0, 0.2) 60%, rgba(0, 0, 0, 0) 80%);
            border-radius: 50%;
            transition: all 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            box-shadow: 0 0 20px 10px rgba(255, 69, 0, 0.4);
        }

        /* Inner intense flame / SVG Filter Fire */
        .map-cell .fire-container::after {
            content: '';
            position: absolute;
            width: 0px;
            height: 0px;
            /* Create a complex gradient that mimics flames */
            background: 
                radial-gradient(ellipse at 50% 100%, rgba(255, 255, 255, 0.9) 0%, rgba(255, 200, 50, 0.8) 20%, rgba(255, 100, 0, 0.6) 40%, rgba(200, 0, 0, 0.4) 60%, transparent 80%),
                radial-gradient(circle at 40% 80%, rgba(255, 150, 0, 0.5) 0%, transparent 40%),
                radial-gradient(circle at 60% 70%, rgba(255, 100, 0, 0.5) 0%, transparent 40%);
            border-radius: 50% 50% 20% 20% / 60% 60% 30% 30%;
            transition: all 0.4s ease-out;
            transform-origin: bottom center;
            /* We will use a CSS filter to create a wavy distortion for the fire */
            filter: blur(1px) contrast(2);
        }

        .map-cell:hover {
            filter: brightness(1.1) saturate(1.15);
            box-shadow: 
                0 0 0 2px rgba(255, 140, 0, 0.6),
                0 8px 15px rgba(0,0,0,0.5), 
                inset 0 0 50px rgba(255, 69, 0, 0.3);
            z-index: 10;
            border-color: rgba(255, 140, 0, 0.9);
        }

        .map-cell:hover .fire-container {
            opacity: 1;
        }

        .map-cell:hover .fire-container::before {
            width: 60px; /* Scaled down glow */
            height: 60px;
            animation: fireGlow 1.5s infinite alternate ease-in-out;
        }

        .map-cell:hover .fire-container::after {
            width: 25px; /* Scaled down flame */
            height: 40px; 
            margin-top: -5px; 
            animation: realFire 0.8s infinite alternate ease-in-out;
        }
        
        @keyframes fireGlow {
            0% { transform: scale(0.95); opacity: 0.6; filter: hue-rotate(-5deg); }
            50% { transform: scale(1.02); opacity: 0.8; filter: hue-rotate(2deg); }
            100% { transform: scale(0.98); opacity: 0.7; filter: hue-rotate(-2deg); }
        }

        @keyframes realFire {
            0% { 
                transform: scale(0.9) scaleY(0.9) skewX(-2deg); 
                opacity: 0.85; 
                background-position: 0% 0%;
            }
            33% {
                transform: scale(1.0) scaleY(1.05) skewX(3deg); 
                opacity: 0.95; 
            }
            66% {
                transform: scale(0.95) scaleY(0.95) skewX(-1deg); 
                opacity: 0.9; 
            }
            100% { 
                transform: scale(1.05) scaleY(1.1) skewX(2deg); 
                opacity: 1; 
                background-position: 5% 5%;
            }
        }
        
        .map-cell.current {
            border-color: #ffd700;
            box-shadow: 0 0 30px #ffd700, inset 0 0 20px #ffd700;
            animation: pulse 2s infinite;
            z-index: 50;
            border-width: 1px;
        }
        .map-cell.current:hover {
            filter: brightness(1.4) saturate(1.6);
            box-shadow: 
                0 0 0 4px #ff8c00,
                0 0 50px rgba(255, 140, 0, 0.8),
                inset 0 0 50px rgba(255, 140, 0, 0.6);
        }
        
        /* Texture Overlay for all cells */
        .map-cell::before {
            content: "";
            position: absolute;
            top: 0; left: 0; right: 0; bottom: 0;
            background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.15'/%3E%3C/svg%3E");
            opacity: 0.4;
            pointer-events: none;
            z-index: 1;
            mix-blend-mode: overlay;
        }

        /* Prevent image dragging */
        .map-cell img {
            pointer-events: none;
            user-select: none;
            -webkit-user-drag: none;
        }

        .map-cell.cleared {
            filter: sepia(0.8) grayscale(0.4) brightness(0.9);
        }
        .map-cell.cleared::after {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%) rotate(-30deg);
            font-size: 24px;
            font-weight: 900;
            color: rgba(139, 0, 0, 0.6);
            pointer-events: none;
            padding: 10px 20px;
            border-radius: 8px;
            z-index: 20;
            letter-spacing: 2px;
            text-transform: uppercase;
            box-shadow: 0 0 10px rgba(139,0,0,0.2);
        }

        /* --- Terrain Themes --- */

        /* WOODS: Ultra-Detailed Realistic Forest */
        .map-cell.woods { 
            background-color: #0d3d0d;
            border-color: #0a2d0a;
            box-shadow: inset 0 0 60px rgba(0,0,0,0.8), inset 0 0 20px rgba(0,0,0,0.3);
        }

        /* FOUNTAIN: Magical water ripples */
        .map-cell.fountain { 
            background-color: #0277bd;
            border-color: #01579b;
        }

        /* DESERT: Hot dunes with grain */
        .map-cell.desert { 
            background-color: #f9a825;
            border-color: #bf360c;
        }

        /* MARKET: Luxurious paved/tiled floor */
        .map-cell.market { 
            background-color: #6a1b9a; 
            border-color: #4a148c;
            background-image: 
                conic-gradient(from 0deg at 50% 50%, rgba(0,0,0,0.2) 0deg, transparent 60deg, rgba(0,0,0,0.2) 120deg, transparent 180deg, rgba(0,0,0,0.2) 240deg, transparent 300deg, rgba(0,0,0,0.2) 360deg),
                radial-gradient(circle at 50% 50%, #8e24aa 0%, #4a148c 100%);
        }

        /* LIBRARY: Checkered wooden floor */
        .map-cell.library { 
            background-color: #3e2723;
            border-color: #1b0000;
            background-image: repeating-linear-gradient(45deg, rgba(0,0,0,0.1), rgba(0,0,0,0.1) 10px, transparent 10px, transparent 20px);
        }

        /* INN: Cozy orange glow */
        .map-cell.inn { 
            background-color: #f57f17;
            border-color: #bc5100;
            background-image: linear-gradient(135deg, rgba(255,255,255,0.1) 25%, transparent 25%, transparent 50%, rgba(255,255,255,0.1) 50%, rgba(255,255,255,0.1) 75%, transparent 75%, transparent);
            background-size: 10px 10px;
        }

        /* BANK: Vault/Treasury */
        .map-cell.bank { 
            background-color: #fbc02d;
            border-color: #f57f17;
            background-image: radial-gradient(circle at center, rgba(255,255,255,0.4) 0%, transparent 60%);
        }

        /* MOUNTAIN: Grey rocky look */
        .map-cell.mountain { 
            background-color: #5d4037;
            border-color: #3e2723;
            background-image: radial-gradient(circle at center, #795548 0%, #4e342e 100%);
            box-shadow: inset 0 0 20px rgba(0,0,0,0.8);
        }
        
        /* --- Region Styles (Applied when not a special terrain) --- */
        
        .map-cell:not(.woods):not(.fountain):not(.desert):not(.market):not(.library):not(.mountain):not(.inn)[data-region="Classic"] {
            background-color: #8d6e63;
            background-image: repeating-linear-gradient(0deg, transparent, transparent 19px, rgba(0,0,0,0.1) 20px), repeating-linear-gradient(90deg, transparent, transparent 19px, rgba(0,0,0,0.1) 20px);
            border-color: #5d4037;
        }
        
        .map-cell:not(.woods):not(.fountain):not(.desert):not(.market):not(.library):not(.mountain):not(.inn)[data-region="Medieval"] {
            background-color: #78909c;
            background-image: 
                linear-gradient(45deg, #607d8b 25%, transparent 25%, transparent 75%, #607d8b 75%, #607d8b),
                linear-gradient(45deg, #607d8b 25%, transparent 25%, transparent 75%, #607d8b 75%, #607d8b);
            background-size: 20px 20px;
            background-position: 0 0, 10px 10px;
            border-color: #37474f;
        }
        
        .map-cell:not(.woods):not(.fountain):not(.desert):not(.market):not(.library):not(.mountain):not(.inn)[data-region="Insect"] {
            background-color: #558b2f;
            background-image: radial-gradient(#33691e 15%, transparent 16%), radial-gradient(#33691e 15%, transparent 16%);
            background-size: 20px 20px;
            background-position: 0 0, 10px 10px;
            border-color: #1b5e20;
        }

        .map-cell:not(.woods):not(.fountain):not(.desert):not(.market):not(.library):not(.mountain):not(.inn)[data-region="Cyborgs"] {
            background-color: #455a64;
            background-image: 
                linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px),
                linear-gradient(0deg, rgba(255,255,255,0.1) 1px, transparent 1px);
            background-size: 10px 10px;
            border-color: #263238;
            box-shadow: inset 0 0 20px #000;
        }

        .map-cell:not(.woods):not(.fountain):not(.desert):not(.market):not(.library):not(.mountain):not(.inn)[data-region="Promoters"] {
            background-color: #c62828;
            background-image: 
                radial-gradient(circle at 50% 50%, #b71c1c 0%, #8b0000 100%);
            border-color: #b71c1c;
            border-style: ridge;
        }

        @keyframes pulse {
             0% { box-shadow: 0 0 0 0 rgba(255, 215, 0, 0.7); }
             70% { box-shadow: 0 0 0 20px rgba(255, 215, 0, 0); }
             100% { box-shadow: 0 0 0 0 rgba(255, 215, 0, 0); }
         }
         
         @keyframes pulseKing {
             0% { transform: scale(1); filter: drop-shadow(0 0 10px gold); }
             50% { transform: scale(1.1); filter: drop-shadow(0 0 20px gold); }
             100% { transform: scale(1); filter: drop-shadow(0 0 10px gold); }
         }

         @keyframes pulseBossKing {
             0% { transform: scale(1); filter: drop-shadow(0 0 10px red); }
             50% { transform: scale(1.1); filter: drop-shadow(0 0 20px red); }
             100% { transform: scale(1); filter: drop-shadow(0 0 10px red); }
         }
      `;
    
    // Set grid columns
     const mapWidth = grandMap.width || 10;
     grid.style.gridTemplateColumns = `repeat(${mapWidth}, 240px)`;
     grid.style.gap = '0px';
     grid.style.padding = '0px';
    
    // Populate
    if (grandMap.map) {
        grandMap.map.forEach(row => {
            row.forEach(node => {
                const cell = document.createElement('div');
                cell.className = 'map-cell';
                
                // Classes based on state
                if (node.x === grandMap.currentX && node.y === grandMap.currentY) {
                    cell.classList.add('current');
                }
                if (node.cleared) {
                    cell.classList.add('cleared');
                }
                
                if (node.board === 'Woods') {
                    cell.classList.add('woods');
                    const num = (node.x * 31 + node.y * 17) % 4 + 1;
                    cell.style.backgroundImage = `url("/static/bigMap/forest${num}.png")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Fountain') {
                    cell.classList.add('fountain');
                    cell.style.backgroundImage = `url("/static/bigMap/lake1.png")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Desert') {
                    cell.classList.add('desert');
                    const num = (node.x * 31 + node.y * 17) % 4 + 1;
                    cell.style.backgroundImage = `url("/static/bigMap/desert${num}.png")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Mountain') {
                    cell.classList.add('mountain');
                    const num = (node.x * 31 + node.y * 17) % 3 + 1;
                    cell.style.backgroundImage = `url("/static/bigMap/mountain${num}.jpg")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Market') {
                    cell.classList.add('market');
                    cell.style.backgroundImage = `url("/static/bigMap/shop.jpg")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Library') {
                    cell.classList.add('library');
                    cell.style.backgroundImage = `url("/static/bigMap/library.jpg")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Inn') {
                    cell.classList.add('inn');
                    cell.style.backgroundImage = `url("/static/bigMap/inn.jpg")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else if (node.board === 'Bank') {
                    cell.classList.add('bank');
                    cell.style.backgroundImage = `url("/static/bigMap/bank.jpg")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                else {
                    cell.classList.add('standard');
                    cell.style.backgroundImage = `url("/static/bigMap/plains1.png")`;
                    cell.style.backgroundSize = 'cover';
                    cell.style.backgroundPosition = 'center';
                }
                
                // Determine Region if missing
                let region = node.region;
                if (!region) {
                    if (node.x < 3) region = 'Classic';
                    else if (node.x < 6) region = 'Medieval';
                    else if (node.x < 9) region = 'Insect';
                    else if (node.x < 12) region = 'Cyborgs';
                    else region = 'Promoters';
                    node.region = region; // Ensure it is saved back to the node object for older saves
                }
                
                cell.setAttribute('data-region', region);

                // Region Icons
                const regionIcons = {
                    'Classic': 'blackPawn.png',
                    'Medieval': 'blackGhost.png',
                    'Insect': 'blackAnt.png',
                    'Cyborgs': 'blackCyborg.png',
                    'Promoters': 'blackSwordsmen.png'
                };
                
                // Use global folderSrc if available, else default to 'lg'
                let fSrc = 'lg';
                if (typeof folderSrc !== 'undefined') fSrc = folderSrc;

                const regionIconName = regionIcons[region] || 'blackPawn.png';
                // Try to find correct path. Since we saw /static/ in loadImages.js, we use that.
                // However, LS showed public folder. Server likely maps /static to public.
                const iconPath = `/static/${fSrc}/${regionIconName}`;
                
                // Difficulty Icons Mapping
                const diffName = node.difficulty ? node.difficulty.name : '';
                let isFinalBossNode = diffName === 'Final Boss';

                // Top Right Region Indicator
                const regionIndicatorHtml = (isFinalBossNode || node.board === 'Mountain') ? '' : `
                    <div style="position:absolute; top: 8px; right: 8px; width: 32px; height: 32px; background: rgba(255,255,255,0.7); border: 2px solid rgba(0,0,0,0.3); border-radius: 50%; display: flex; justify-content: center; align-items: center; box-shadow: 0 2px 4px rgba(0,0,0,0.5); z-index: 20;">
                        <img src="${iconPath}" style="width: 80%; height: 80%; object-fit: contain; filter: drop-shadow(1px 1px 1px black);" title="${region} Territory">
                    </div>
                `;

                // We prioritize region images over generic difficulty icons, but keep Boss/Special markers if needed.
                // For now, let's use the region image as the base for all combat nodes.
                // Maybe overlay a "Crown" for bosses?
                
                let isBoss = diffName.includes('Boss') || diffName.includes('King') || diffName.includes('Royal') || diffName.includes('Warlord') || diffName.includes('End');

                // Status Overrides
                let isCurrent = node.x === grandMap.currentX && node.y === grandMap.currentY;
                
                if (isCurrent) {
                    // Player Position - Show King!
                    icon = `<img src="/static/lg/whiteKing.png" style="width:90%; height:90%; object-fit:contain; filter: drop-shadow(0 0 10px gold); animation: pulseKing 2s infinite;">`;
                } else if (isFinalBossNode && !node.cleared) {
                    // Final Boss - Show Pulsing Black King
                    icon = `<img src="/static/lg/blackKing.png" style="width:90%; height:90%; object-fit:contain; filter: drop-shadow(0 0 10px red); animation: pulseBossKing 2s infinite;">`;
                } else if (node.cleared) {
                     icon = '🏳️'; // Cleared/Conquered
                } else if (node.board === 'Market') {
                     icon = '<img src="/static/bigMap/shopIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; filter: drop-shadow(1px 1px 2px rgba(0,0,0,0.5)); border-radius: 4px;">';
                } else if (node.board === 'Library') {
                     icon = '<img src="/static/bigMap/experienceIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; filter: drop-shadow(1px 1px 2px rgba(0,0,0,0.5)); border-radius: 4px;">';
                } else if (node.board === 'Inn') {
                     icon = '<img src="/static/bigMap/innIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; filter: drop-shadow(1px 1px 2px rgba(0,0,0,0.5)); border-radius: 4px;">';
                } else if (node.board === 'Bank') {
                     icon = '<img src="/static/bigMap/bank-icon.jpg" style="height: 2em; width: 2em; vertical-align: middle; filter: drop-shadow(1px 1px 2px rgba(0,0,0,0.5)); border-radius: 4px;">';
                } else if (node.board === 'Mountain') {
                     icon = ''; // No combat icon on mountains
                } else {
                     // Combat Node
                     // Use Image
                     icon = `<img src="${iconPath}" style="width:80%; height:80%; object-fit:contain; filter: drop-shadow(1px 1px 2px black);">`;
                     
                     // Add boss marker if needed
                     if (isBoss) {
                         icon += `<span style="position:absolute; top:-5px; right:-5px; font-size:12px;">👑</span>`;
                     }
                }
                
                // Tooltip
                let desc = node.difficulty ? node.difficulty.description : '';
                if (node.board === 'Bank') {
                    desc = `You win ${node.enemyPower} gold without battle`;
                } else if (node.board === 'Inn') {
                    desc = `You win ${node.enemyPower} food without battle`;
                } else if (node.board === 'Library') {
                    desc = `You win ${node.enemyPower} experience without battle`;
                }

                if (isFinalBossNode) {
                    cell.title = `${region} Region\nDifficulty: ${diffName} (Power: ${node.enemyPower})\n${desc}`;
                } else if (node.board === 'Mountain') {
                    cell.title = `Mountain\n${desc}`;
                } else {
                    cell.title = `${region} Region\nDifficulty: ${diffName} (Power: ${node.enemyPower})\nReward Cap: ${node.rewardCap}\n${desc}`;
                }

                let contentHtml = `<div class="fire-container"></div>
                <div style="position:relative; width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding: 10px; z-index: 2;">`;
                
                // Main Icon
                if (isCurrent || isFinalBossNode) {
                    // Player or Final Boss: Keep centered and prominent
                    contentHtml += `<div class="map-cell-icon" style="flex-grow:1; display:flex; align-items:center; justify-content:center; width:100%; filter: drop-shadow(0 5px 5px rgba(0,0,0,0.5)); transform: scale(1.0);">${icon}</div>`;
                }
                
                // Rewards Display
                let rewardsHtml = '';
                if (!node.cleared && node.board === 'Library') {
                     // Library shows King Experience instead of standard rewards
                     rewardsHtml = `<div class="map-cell-rewards" style="display: flex; gap: 10px; font-size: 16px; font-weight:bold; color: #fff; text-shadow: 2px 2px 2px #000; background: rgba(0,0,0,0.75); padding: 4px 8px; border-radius: 8px; margin-bottom: 6px; pointer-events: auto; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.5);"><span title="King Experience" style="display:flex; align-items:center;"><img src="/static/bigMap/experienceIcon.jpg" class="food-icon-responsive" alt="Experience" style="height: 2em; width: 2em; vertical-align: middle;">${node.enemyPower}</span></div>`;
                } else if (!node.cleared && node.board === 'Inn') {
                     rewardsHtml = `<div class="map-cell-rewards" style="display: flex; gap: 10px; font-size: 16px; font-weight:bold; color: #fff; text-shadow: 2px 2px 2px #000; background: rgba(0,0,0,0.75); padding: 4px 8px; border-radius: 8px; margin-bottom: 6px; pointer-events: auto; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.5);"><span title="Food" style="display:flex; align-items:center;"><img src="/static/bigMap/foodIcon.png" class="food-icon-responsive" alt="Food" style="height: 2em; width: 2em; vertical-align: middle;">${node.enemyPower}</span></div>`;
                } else if (!node.cleared && node.board === 'Bank') {
                     rewardsHtml = `<div class="map-cell-rewards" style="display: flex; gap: 10px; font-size: 16px; font-weight:bold; color: #fff; text-shadow: 2px 2px 2px #000; background: rgba(0,0,0,0.75); padding: 4px 8px; border-radius: 8px; margin-bottom: 6px; pointer-events: auto; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.5);"><span title="Gold" style="display:flex; align-items:center;"><img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" alt="Gold" style="height: 2em; width: 2em; vertical-align: middle;">${node.enemyPower}</span></div>`;
                } else if (!node.cleared && node.board === 'Market') {
                     rewardsHtml = `<div class="map-cell-rewards" style="display: flex; gap: 10px; font-size: 16px; font-weight:bold; color: #fff; text-shadow: 2px 2px 2px #000; background: rgba(0,0,0,0.75); padding: 4px 8px; border-radius: 8px; margin-bottom: 6px; pointer-events: auto; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.5);"><span title="Shop Size" style="display:flex; align-items:center;"><img src="/static/bigMap/shopIcon.jpg" class="food-icon-responsive" alt="Shop Size" style="height: 2em; width: 2em; vertical-align: middle;">${node.enemyPower || 6}</span></div>`;
                } else if (!node.cleared && node.rewards && node.board !== 'Market' && node.board !== 'Mountain' && node.board !== 'Inn' && node.board !== 'Bank' && !isFinalBossNode) {
                     const r = node.rewards;
                     let parts = [];
                     const rosterFull = typeof rpgState !== 'undefined' && rpgState.playerRoster && rpgState.playerRoster.length >= 24;
                     const hasPiece = r.pieces && r.pieces.length > 0;
                     
                     if (hasPiece && !rosterFull) {
                         // Only piece reward is given, don't show gold
                     } else if (r.gold > 0) {
                         parts.push(`<span title="Gold" style="display:flex; align-items:center;"><img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" alt="Gold" style="height: 2em; width: 2em; vertical-align: middle;">${r.gold}</span>`);
                     }
                     
                     if (hasPiece && !rosterFull) {
                         // Check for specific piece
                         if (r.specificPiece && typeof window[r.specificPiece] === 'function') {
                             // Create temp piece to get icon
                             try {
                                 const p = window[r.specificPiece]('white', 0, 0);
                                 const iconUrl = `/static/${p.icon}`;
                                 
                                 parts.push(`
                                    <span class="reward-unit-icon" data-factory="${r.specificPiece}" title="Unit Reward: ${p.name || 'Unit'}" style="cursor:help; display:inline-flex; align-items:center; background: rgba(255,255,255,0.2); border-radius: 4px; padding: 2px;">
                                        <img src="${iconUrl}" style="width:24px; height:24px; margin-right:2px; vertical-align:middle; filter: drop-shadow(1px 1px 2px black);">
                                        <span style="font-size:12px; background:#222; color:#ffd700; border:1px solid #ffd700; border-radius:50%; width:16px; height:16px; display:inline-flex; align-items:center; justify-content:center; margin-left:2px; font-weight:900;">i</span>
                                    </span>
                                 `);
                             } catch(e) {
                                 parts.push(`<span title="Units">♟️${r.pieces.length}</span>`);
                             }
                         } else {
                             parts.push(`<span title="Units">♟️${r.pieces.length}</span>`);
                         }
                     }
                     
                     if (parts.length > 0) {
                         rewardsHtml = `<div class="map-cell-rewards" style="display: flex; gap: 10px; font-size: 16px; font-weight:bold; color: #fff; text-shadow: 2px 2px 2px #000; background: rgba(0,0,0,0.75); padding: 4px 8px; border-radius: 8px; margin-bottom: 6px; pointer-events: auto; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.5);">${parts.join('')}</div>`;
                     }
                }

                // Level / Power Indicator (Badge) - Hide if current? Or show?
                // Maybe hide level if it's the player, or show "YOU"
                if (isCurrent) {
                     contentHtml += `<div class="map-cell-level" style="visibility:hidden;">YOU</div>`;
                } else {
                     // Use margin-top: auto to ensure it stays at the bottom even when icon is absolute
                     contentHtml += `
                     <div style="margin-top:auto; display:flex; flex-direction:column; align-items:center; width:100%; pointer-events:none;">
                        ${rewardsHtml}
                     </div>`;
                }
                
                contentHtml += `</div>${regionIndicatorHtml}`;

                cell.innerHTML = contentHtml;
                                  
                grid.appendChild(cell);

                // Click Handler for Cell (Popup)
                cell.onclick = (e) => {
                    // Ignore clicks on info buttons
                    if (e.target.closest('.reward-unit-icon')) return;
                    
                    if (isCurrent) {
                        // Close the map modal if it's open
                        const mapDialog = document.getElementById('mapDialog');
                        if (mapDialog) mapDialog.close();
                        
                        if (node.board === 'Market' && typeof showShopModal === 'function') {
                            showShopModal(true);
                        } else {
                            // Open the Reorder Army modal
                            if (typeof showReorderModal === 'function' && typeof rpgState !== 'undefined') {
                                // Pass a callback that just re-opens the map dialog
                                showReorderModal(rpgState.playerRoster, () => {
                                    // Update Map UI before showing
                                    const kingLevelDisplay = document.getElementById('mapKingLevelDisplay');
                                    if (kingLevelDisplay) kingLevelDisplay.innerText = rpgState.kingLevel || 1;
                                    const kingExpDisplay = document.getElementById('mapKingExpDisplay');
                                    if (kingExpDisplay) kingExpDisplay.innerText = Math.floor(rpgState.kingExp || 0);
                                    const kingNextExpDisplay = document.getElementById('mapKingNextExpDisplay');
                                    if (kingNextExpDisplay && typeof KING_EXP_THRESHOLDS !== 'undefined') {
                                        kingNextExpDisplay.innerText = rpgState.kingLevel < rpgState.maxKingLevel ? KING_EXP_THRESHOLDS[rpgState.kingLevel] : 'Max';
                                    }
                                    const mDialog = document.getElementById('mapDialog');
                                    if (mDialog) mDialog.showModal();
                                }, true); // The `true` parameter forces the button text to be "Confirm Army"
                            } else {
                                console.warn("Reorder army function or state not available.");
                            }
                        }
                    } else {
                        showMapCellPopup(node, grandMap);
                    }
                };
            });
        });
        
        // Add click handlers for reward icons (delegation or direct)
        // Since we are rebuilding the grid, we can just select all .reward-unit-icon
        setTimeout(() => {
             const unitIcons = grid.querySelectorAll('.reward-unit-icon');
             unitIcons.forEach(icon => {
                 icon.onclick = (e) => {
                     e.stopPropagation(); // Don't trigger map movement
                     const factory = icon.getAttribute('data-factory');
                     if (factory && typeof showPieceDiscoveryModal === 'function') {
                         showPieceDiscoveryModal(factory);
                     } else {
                         console.warn("showPieceDiscoveryModal not found or factory invalid");
                     }
                 };
             });
        }, 0);
    }
    
    modal.showModal();
    
    // Center scroll on current node
    setTimeout(() => {
        const currentCell = grid.querySelector('.current');
        if (currentCell && container) {
            const scrollX = currentCell.offsetLeft - (container.clientWidth / 2) + (currentCell.offsetWidth / 2);
            const scrollY = currentCell.offsetTop - (container.clientHeight / 2) + (currentCell.offsetHeight / 2);
            
            container.scrollTo({
                left: scrollX,
                top: scrollY,
                behavior: 'smooth'
            });
        }
    }, 50);

    // Drag to scroll logic
    let isDown = false;
    let startX, startY, scrollLeft, scrollTop;

    const startDrag = (e) => {
        isDown = true;
        container.classList.add('active');
        // Get correct coordinate (Touch vs Mouse)
        const pageX = e.touches ? e.touches[0].pageX : e.pageX;
        const pageY = e.touches ? e.touches[0].pageY : e.pageY;
        
        startX = pageX - container.offsetLeft;
        startY = pageY - container.offsetTop;
        scrollLeft = container.scrollLeft;
        scrollTop = container.scrollTop;
    };
    
    const stopDrag = () => {
        isDown = false;
        container.classList.remove('active');
    };
    
    const moveDrag = (e) => {
        if (!isDown) return;
        e.preventDefault();
        
        const pageX = e.touches ? e.touches[0].pageX : e.pageX;
        const pageY = e.touches ? e.touches[0].pageY : e.pageY;
        
        const x = pageX - container.offsetLeft;
        const y = pageY - container.offsetTop;
        const walkX = (x - startX) * 1.5; // scroll-speed
        const walkY = (y - startY) * 1.5;
        container.scrollLeft = scrollLeft - walkX;
        container.scrollTop = scrollTop - walkY;
    };

    // Mouse Events
    container.onmousedown = startDrag;
    container.onmouseleave = stopDrag;
    container.onmouseup = stopDrag;
    container.onmousemove = moveDrag;
    
    // Touch Events
    container.ontouchstart = startDrag;
    container.ontouchend = stopDrag;
    container.ontouchmove = moveDrag;
}

function showMapCellPopup(node, grandMap) {
    // Remove existing popup if any
    const existing = document.getElementById('mapCellPopup');
    if (existing) existing.remove();

    // Ensure the node has its army and actual enemy value generated before we display its stats
    if (typeof ensureNodeArmy === 'function' && node.board !== 'Market' && node.board !== 'Library' && node.board !== 'Bank' && node.board !== 'Mountain' && !node.cleared) {
        ensureNodeArmy(node);
    }

    const popup = document.createElement('dialog');
    popup.id = 'mapCellPopup';
    popup.style.cssText = `
        padding: 20px;
        border: 4px solid #5d4037;
        border-radius: 8px;
        background: #fdf6e3;
        color: #4e342e;
        box-shadow: 0 0 20px rgba(0,0,0,0.8);
        text-align: center;
        min-width: 300px;
        z-index: 1000;
        font-family: 'Georgia', serif;
    `;
    
    // Check if move is valid
    const dxRaw = node.x - grandMap.currentX;
    const dyRaw = node.y - grandMap.currentY;
    const dx = Math.abs(dxRaw);
    const dy = Math.abs(dyRaw);
    const isAdjacent = RPGStats.movementFreedom.some(dir => dir.dx === dxRaw && dir.dy === dyRaw);
    const isCurrent = (dx === 0 && dy === 0);
    
    // Title
    let diffName = node.difficulty ? node.difficulty.name : 'Unknown';
    if (node.board === 'Bank') {
        diffName = 'Bank';
    } else if (node.board === 'Inn') {
        diffName = 'Inn';
    } else if (node.board === 'Library') {
        diffName = 'Library';
    }
    const region = node.region || 'Unknown Region';
    
    let content = '';
    if (node.board === 'Mountain') {
        content = `
            <h2 style="margin-top:0; color:#5d4037; border-bottom: 2px solid #5d4037; padding-bottom: 5px;">Mountain Range</h2>
        `;
    } else {
        content = `
            <h2 style="margin-top:0; color:#5d4037; border-bottom: 2px solid #5d4037; padding-bottom: 5px;">${region}</h2>
            <h3 style="margin:10px 0; color: #8b4513;">${diffName}</h3>
        `;
    }

    // The enemy General of this square (chosen once, kept for the battle).
    if (typeof nodeHasGeneral === 'function' && nodeHasGeneral(node)) {
        content += `<p class="popup-general" style="margin:5px 0 10px; font-weight:bold; color:#b71c1c;">General: ...</p>`;
    }
    
    if (typeof RPGStats !== 'undefined' && RPGStats.scoutingLevel >= 2 && node.board !== 'Market' && node.board !== 'Library' && node.board !== 'Mountain') {
        // Pre-calculate exact layout for preview
        let previewMaxX = 7;
        let previewMaxY = 7;
        if (node.board === 'Desert') {
            if (node.desertSize === undefined) {
                // Determine size from mapSeed or fallback
                if (node.mapSeed === undefined) {
                    node.mapSeed = Math.random() * 10000;
                    if (typeof saveProgress === 'function') saveProgress();
                }
                const seededRandom = () => {
                    const val = Math.sin(node.mapSeed) * 10000;
                    return val - Math.floor(val);
                };
                node.desertSize = seededRandom() < 0.5 ? 9 : 10;
                if (typeof saveProgress === 'function') saveProgress();
            }
            previewMaxX = node.desertSize - 1;
            previewMaxY = node.desertSize - 1;
        } else if (node.board === 'Tunnel') {
            if (node.tunnelWidth === undefined) {
                if (node.mapSeed === undefined) {
                    node.mapSeed = Math.random() * 10000;
                    if (typeof saveProgress === 'function') saveProgress();
                }
                const seededRandom = () => {
                    const val = Math.sin(node.mapSeed) * 10000;
                    return val - Math.floor(val);
                };
                node.tunnelWidth = Math.floor(seededRandom() * 4) + 4; // 4 to 7
                if (typeof saveProgress === 'function') saveProgress();
            }
            previewMaxX = node.tunnelWidth - 1;
            previewMaxY = 7;
        }
        let boardPreview = [];
        for(let y=0; y<=previewMaxY; y++){
            boardPreview[y] = [];
            for(let x=0; x<=previewMaxX; x++){
                boardPreview[y][x] = true; // default exists
            }
        }
        
        if (node.board === 'Woods') {
            if (node.customTrees) {
                node.customTrees.forEach(b => { boardPreview[b.y][b.x] = false; });
            } else {
                if (node.mapSeed === undefined) {
                    node.mapSeed = Math.random() * 10000;
                    if (typeof saveProgress === 'function') saveProgress();
                }
                const seed = node.mapSeed;
                const candidateSquares = [];
                for (let x = 0; x <= previewMaxX; x++) {
                    for (let y = 2; y <= 5; y++) {
                        candidateSquares.push({ x, y });
                    }
                }
                let currentSeed = seed;
                const seededRandom = () => {
                    const val = Math.sin(currentSeed++) * 10000;
                    return val - Math.floor(val);
                };
                for (let i = candidateSquares.length - 1; i > 0; i--) {
                    const j = Math.floor(seededRandom() * (i + 1));
                    [candidateSquares[i], candidateSquares[j]] = [candidateSquares[j], candidateSquares[i]];
                }
                const bushes = candidateSquares.slice(0, 6);
                bushes.forEach(b => { boardPreview[b.y][b.x] = false; });
            }
        } else if (node.board === 'Fountain') {
            // Fountain logic
            if (node.fountainX === undefined) {
                node.fountainX = Math.floor(Math.random() * 7);
                node.fountainY = Math.floor(Math.random() * 7);
                if (typeof saveProgress === 'function') saveProgress();
            }
            const fx = node.fountainX;
            const fy = node.fountainY !== undefined ? node.fountainY : 3;
            if (fy <= 6 && fx <= 6) {
                boardPreview[fy][fx] = false;
                boardPreview[fy][fx+1] = false;
                boardPreview[fy+1][fx] = false;
                boardPreview[fy+1][fx+1] = false;
            }
        }

        // Calculate enemy piece positions
        let enemyPieces = [];
        if (node.customArmy && node.customArmy.length > 0) {
            enemyPieces = node.customArmy;
        } else if (node.army && node.army.length > 0) {
            const frontLineFacts = typeof frontLineFactories !== 'undefined' ? frontLineFactories : ['rpgPawnFactory'];
            const front = node.army.filter(u => u && frontLineFacts.includes(u));
            let backline = node.army.filter(u => u && !frontLineFacts.includes(u));
            
            let seed = node.mapSeed || 12345;
            const seededRandom = () => {
                const val = Math.sin(seed++) * 10000;
                return val - Math.floor(val);
            };
            
            const kings = backline.filter(u => u && u.toLowerCase().includes('king'));
            const others = backline.filter(u => u && !u.toLowerCase().includes('king'));
            const availableSlots = (node.board === 'Tunnel') ? (previewMaxX + 1) * 2 : (previewMaxX + 1);
            if (kings.length + others.length > availableSlots) {
                const allowedOthersCount = Math.max(0, availableSlots - kings.length);
                for (let i = others.length - 1; i > 0; i--) {
                    const j = Math.floor(seededRandom() * (i + 1));
                    [others[i], others[j]] = [others[j], others[i]];
                }
                others.splice(allowedOthersCount);
            }
            backline = [...kings, ...others];
            for (let i = backline.length - 1; i > 0; i--) {
                const j = Math.floor(seededRandom() * (i + 1));
                [backline[i], backline[j]] = [backline[j], backline[i]];
            }
            
            const placePreviewArmy = (roster, rows) => {
                let result = [];
                let currentRowIndex = 0;
                let px = 0;
                let py = rows[currentRowIndex];
                
                const isValidSquare = (bx, by) => {
                    if (by < 0 || by > previewMaxY || bx < 0 || bx > previewMaxX) return false;
                    return boardPreview[by][bx] !== false;
                };
                
                const advance = () => {
                    px++;
                    if (px > previewMaxX) {
                        px = 0;
                        currentRowIndex++;
                        if (currentRowIndex >= rows.length) return false;
                        py = rows[currentRowIndex];
                    }
                    return true;
                };
                
                for (const factoryName of roster) {
                    let attempts = 0;
                    while (!isValidSquare(px, py) && attempts < 100) {
                        if (!advance()) return result;
                        attempts++;
                    }
                    if (attempts >= 100) return result;
                    if (factoryName) {
                        result.push({ factory: factoryName, x: px, y: py });
                    }
                    if (!advance()) return result;
                }
                return result;
            };
            
            if (node.board === 'Tunnel') {
                enemyPieces = [
                    ...placePreviewArmy(front, [2, 3]),
                    ...placePreviewArmy(backline, [0, 1])
                ];
            } else {
                enemyPieces = [
                    ...placePreviewArmy(front, [1]),
                    ...placePreviewArmy(backline, [0])
                ];
            }
        }
        
        // Render mini board preview
        const boardWidthPx = (previewMaxX + 1) * 30;
        const boardHeightPx = (previewMaxY + 1) * 30;
        const rowHeightPct = 100 / (previewMaxY + 1);
        const colWidthPct = 100 / (previewMaxX + 1);
        let miniBoardHtml = `<div style="display:flex; flex-direction:column; border: 4px solid #5d4037; background: #fff; width: ${boardWidthPx}px; height: ${boardHeightPx}px; margin: 10px auto; box-shadow: 0 4px 8px rgba(0,0,0,0.3); border-radius: 4px; overflow: hidden;">`;
        for(let y=0; y<=previewMaxY; y++){
            miniBoardHtml += `<div style="display:flex; height: ${rowHeightPct}%;">`;
            for(let x=0; x<=previewMaxX; x++){
                const isLight = (x + y) % 2 === 0;
                const bgColor = isLight ? '#f0d9b5' : '#b58863';
                let sqContent = '';
                if (!boardPreview[y][x]) {
                    if (node.board === 'Woods') sqContent = '🌲';
                    if (node.board === 'Fountain') sqContent = '💧';
                } else {
                    const pieceOnSq = enemyPieces.find(p => p.x === x && p.y === y);
                    if (pieceOnSq) {
                        let iconUrl = '';
                        try {
                            const p = window[pieceOnSq.factory]('black', 0, 0);
                            if (p && p.icon) {
                                iconUrl = `/static/${p.icon}`;
                            }
                        } catch(e) {}
                        
                        if (iconUrl) {
                            sqContent = `<img src="${iconUrl}" style="width: 80%; height: 80%; object-fit: contain; filter: drop-shadow(1px 1px 1px rgba(0,0,0,0.5));">`;
                        } else {
                            sqContent = '<span style="font-size:16px; filter: drop-shadow(1px 1px 1px rgba(0,0,0,0.5));">♟️</span>';
                        }
                    }
                }
                miniBoardHtml += `<div style="width: ${colWidthPct}%; height: 100%; background: ${bgColor}; display:flex; align-items:center; justify-content:center; font-size:20px;">${sqContent}</div>`;
            }
            miniBoardHtml += `</div>`;
        }
        miniBoardHtml += `</div>`;
        
        content += `<p style="margin:5px 0; color: #2e7d32; font-weight: bold;">Terrain Layout: ${node.board || 'Standard'}</p>`;
        content += miniBoardHtml;
    } else if (typeof RPGStats !== 'undefined' && RPGStats.scoutingLevel >= 2 && node.board !== 'Market') {
        content += `<p style="margin:5px 0; color: #2e7d32; font-weight: bold;">Terrain: ${node.board}</p>`;
    }
    
    if (node.board !== 'Mountain') {
        let desc = node.difficulty ? node.difficulty.description : '';
        if (node.description) {
            desc = node.description;
        } else if (node.board === 'Bank') {
            desc = `You win ${node.enemyPower} gold without battle`;
        } else if (node.board === 'Inn') {
            desc = `You win ${node.enemyPower} food without battle`;
        } else if (node.board === 'Library') {
            desc = `You win ${node.enemyPower} experience without battle`;
        }
        content += `<p style="font-size: 14px; font-style: italic;">${desc}</p>`;
    }
    
    content += `
        <div class="responsive-modal-buttons" style="margin-top:20px; display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
    `;
    
    // Actions
    if (isCurrent) {
        content += `<p style="color:#8bc34a; width: 100%;">You are here.</p>`;
    } else if (node.board === 'Mountain') {
        if (typeof RPGStats !== 'undefined' && RPGStats.mountaineerLevel > 0) {
            const canAttack = isAdjacent;
            const btnStyle = `padding: 10px 20px; font-weight:normal; letter-spacing: 1px; cursor:pointer; border:2px solid #4e342e; border-radius:4px; margin-bottom: 5px; font-family: 'Lilita One', cursive;`;
            if (canAttack) {
                 content += `<button id="popupMoveBtn" style="${btnStyle} background:#e0e0e0; color:#424242;">🚶 Move Here</button>`;
            } else {
                 content += `<button disabled style="${btnStyle} background:#f5f5f5; color:#9e9e9e; cursor:not-allowed;">🚶 Move Here (Too Far)</button>`;
            }
            content += `<p style="color:#e53935; width: 100%; font-weight:bold;">Mountain Range</p>`;
        } else {
            content += `<p style="color:#e53935; width: 100%; font-weight:bold;">Impassable Terrain</p>`;
        }
    } else if (node.cleared) {
        const canAttack = isAdjacent;
        const btnStyle = `padding: 10px 20px; font-weight:normal; letter-spacing: 1px; cursor:pointer; border:2px solid #4e342e; border-radius:4px; margin-bottom: 5px; font-family: 'Lilita One', cursive;`;
        
        if (canAttack) {
             content += `<button id="popupMoveBtn" style="${btnStyle} background:#e0e0e0; color:#424242;">🚶 Move Here</button>`;
        } else {
             content += `<button disabled style="${btnStyle} background:#f5f5f5; color:#9e9e9e; cursor:not-allowed;">🚶 Move Here (Too Far)</button>`;
        }
        content += `<p style="color:#aaa; width: 100%; margin-top:5px; margin-bottom:0;">Area Cleared.</p>`;
    } else {
        // Attack Button
        const canAttack = isAdjacent;
        const btnStyle = `padding: 10px 20px; font-weight:normal; letter-spacing: 1px; cursor:pointer; border:2px solid #4e342e; border-radius:4px; margin-bottom: 5px; font-family: 'Lilita One', cursive;`;
        
        if (node.board === 'Market') {
             if (canAttack) {
                 content += `<button id="popupAttackBtn" style="${btnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/shopIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Enter Market</button>`;
             } else {
                 content += `<button disabled style="${btnStyle} background:#d7ccc8; color:#8d6e63; cursor:not-allowed;"><img src="/static/bigMap/shopIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Enter Market (Too Far)</button>`;
             }
        } else if (node.board === 'Library') {
             if (canAttack) {
                 content += `<button id="popupAttackBtn" style="${btnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/experienceIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Enter Library</button>`;
             } else {
                 content += `<button disabled style="${btnStyle} background:#d7ccc8; color:#8d6e63; cursor:not-allowed;"><img src="/static/bigMap/experienceIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Enter Library (Too Far)</button>`;
             }
        } else if (node.board === 'Inn') {
             if (canAttack) {
                 content += `<button id="popupAttackBtn" style="${btnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/innIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Rest at Inn</button>`;
             } else {
                 content += `<button disabled style="${btnStyle} background:#d7ccc8; color:#8d6e63; cursor:not-allowed;"><img src="/static/bigMap/innIcon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Rest at Inn (Too Far)</button>`;
             }
        } else if (node.board === 'Bank') {
             if (canAttack) {
                 content += `<button id="popupAttackBtn" style="${btnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/bank-icon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Visit Bank</button>`;
             } else {
                 content += `<button disabled style="${btnStyle} background:#d7ccc8; color:#8d6e63; cursor:not-allowed;"><img src="/static/bigMap/bank-icon.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Visit Bank (Too Far)</button>`;
             }
        } else {
             if (canAttack) {
                 content += `<button id="popupAttackBtn" style="${btnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/swords.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Attack</button>`;
             } else {
                 content += `<button disabled style="${btnStyle} background:#d7ccc8; color:#8d6e63; cursor:not-allowed;"><img src="/static/bigMap/swords.jpg" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Attack (Too Far)</button>`;
             }
        }
    }
    
    // Info Button (Rewards)
    if (node.board !== 'Mountain') {
        const infoBtnStyle = `padding: 10px 20px; font-weight:normal; letter-spacing: 1px; cursor:pointer; border:2px solid #4e342e; border-radius:4px; margin-bottom: 5px; font-family: 'Lilita One', cursive;`;
        if (node.board === 'Market') {
             if (typeof RPGStats !== 'undefined' && RPGStats.scoutingLevel >= 2) {
                 content += `<button id="popupInfoBtn" style="${infoBtnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/eyeActive.png" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Scout Market</button>`;
             } else {
                 content += `<button disabled style="${infoBtnStyle} background:#e0e0e0; color:#9e9e9e; cursor:not-allowed;" title="Requires Scouting Level 2"><img src="/static/bigMap/eyeInactive.png" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Scout Market (Req. Scouting Lvl 2)</button>`;
             }
        } else if (node.board !== 'Library' && node.board !== 'Inn' && node.board !== 'Bank') {
             if (typeof RPGStats !== 'undefined' && RPGStats.scoutingLevel >= 1) {
                 content += `<button id="popupEnemyBtn" style="${infoBtnStyle} background:#e6d5ac; color:#4e342e;"><img src="/static/bigMap/eyeActive.png" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px;"> Scout Enemies</button>`;
             } else {
                 content += `<button disabled style="${infoBtnStyle} background:#e0e0e0; color:#9e9e9e; cursor:not-allowed;" title="Requires Scouting Level 1"><img src="/static/bigMap/eyeInactive.png" style="height: 2em; width: 2em; vertical-align: middle; margin-right: 2px; border-radius: 2px; opacity: 0.5;"> Scout Enemies (Req. Scouting Lvl 1)</button>`;
             }
        }
    }   
    
    content += `</div>
        <div style="margin-top:15px; padding-top:15px; border-top: 1px solid rgba(93, 64, 55, 0.3);">
            <button id="popupCloseBtn" style="padding: 8px 16px; background:#e6d5ac; border:2px solid #5d4037; color:#4e342e; border-radius:4px; cursor:pointer; font-weight:normal; letter-spacing: 1px; font-family: 'Lilita One', cursive;">Close</button>
        </div>
    `;
    
    popup.innerHTML = content;
    document.body.appendChild(popup);
    popup.showModal();

    const generalEl = popup.querySelector('.popup-general');
    if (generalEl && typeof rpgBotsReady !== 'undefined') {
        rpgBotsReady.then(() => { generalEl.textContent = `General: ${ensureNodeGeneral(node).name}`; });
    }
    
    // Handlers
    const closeBtn = document.getElementById('popupCloseBtn');
    closeBtn.onclick = () => popup.close();
    
    const attackBtn = document.getElementById('popupAttackBtn');
    if (attackBtn) {
        attackBtn.onclick = () => {
            popup.close();
            // Trigger Movement/Attack logic
            if (typeof startLevel !== 'undefined' && typeof rpgState !== 'undefined') {
                rpgState.food -= RPGStats.foodLostOnMovement;
                if (typeof updateGoldDisplay === 'function') updateGoldDisplay();

                const option = {
                    type: `${diffName}`,
                    node: node,
                    description: node.difficulty.description,
                    rewardCap: node.rewardCap,
                    enemyValue: node.actualEnemyValue || node.enemyPower,
                    boardShape: node.board || 'Standard',
                    army: node.army,
                    region: node.region, // Pass the region to startLevel
                    customTrees: node.customTrees,
                    fountainX: node.fountainX,
                    fountainY: node.fountainY,
                    desertSize: node.desertSize,
                    difficultyIndex: 0
                };
                
                 if (node.board === 'Market') {
                     option.rewardType = 'none';
                 } else if (node.board === 'Library') {
                     if (typeof gainKingExperience === 'function') {
                         gainKingExperience(node.enemyPower);
                     } else {
                         // Fallback
                         rpgState.kingExp += node.enemyPower;
                     }
                     node.cleared = true;
                      node.enemyPower = 0;
                      
                      if (typeof updateGoldDisplay === 'function') updateGoldDisplay();
                      
                      const mapDialog = document.getElementById('mapDialog');
                     if(mapDialog) mapDialog.close();
                     
                     grandMap.moveTo(node.x, node.y);
                     if(typeof saveProgress === 'function') saveProgress();
                     
                     if (typeof showNotification === 'function') {
                         showNotification(`Gained ${node.enemyPower} King Experience!`, 'success');
                     } else if (typeof showAlert === 'function') {
                         showAlert(`Gained ${node.enemyPower} King Experience!`);
                     }
                     
                     if (typeof showSkillSelectionModal === 'function' && rpgState.pendingSkillSelections > 0) {
                         showSkillSelectionModal();
                     } else if (typeof showMapModal === 'function') {
                         showMapModal();
                     }
                     return; // Skip startLevel
                 } else if (node.board === 'Inn') {
                     const foodGained = node.enemyPower;
                     rpgState.food += foodGained;
                     
                     node.cleared = true;
                     node.enemyPower = 0;
                     
                     if (typeof updateGoldDisplay === 'function') updateGoldDisplay();
                     
                     const mapDialog = document.getElementById('mapDialog');
                     if(mapDialog) mapDialog.close();
                     
                     grandMap.moveTo(node.x, node.y);
                     if(typeof saveProgress === 'function') saveProgress();
                     
                     if (typeof showNotification === 'function') {
                         showNotification(`Gained ${foodGained} Food!`, 'success');
                     } else if (typeof showAlert === 'function') {
                         showAlert(`Gained ${foodGained} Food!`);
                     }
                     
                     if (typeof showMapModal === 'function') {
                         showMapModal();
                     }
                     return; // Skip startLevel
                 } else if (node.board === 'Bank') {
                     const goldGained = node.enemyPower;
                     rpgState.gold += goldGained;
                     
                     node.cleared = true;
                     node.enemyPower = 0;
                     
                     if (typeof updateGoldDisplay === 'function') updateGoldDisplay();
                     
                     const mapDialog = document.getElementById('mapDialog');
                     if(mapDialog) mapDialog.close();
                     
                     grandMap.moveTo(node.x, node.y);
                     if(typeof saveProgress === 'function') saveProgress();
                     
                     if (typeof showNotification === 'function') {
                         showNotification(`Gained ${goldGained} Gold!`, 'success');
                     } else if (typeof showAlert === 'function') {
                         showAlert(`Gained ${goldGained} Gold!`);
                     }
                     
                     if (typeof showMapModal === 'function') {
                         showMapModal();
                     }
                     return; // Skip startLevel
                 } else {
                     const rosterFull = rpgState.playerRoster.length >= 24;
                     if (node.rewards) {
                         const r = node.rewards;
                         const hasPiece = r.pieces && r.pieces.length > 0;
                         if (hasPiece && !rosterFull) {
                              option.rewardType = 'piece';
                              option.rewardContent = r.specificPiece;
                              if (typeof getPieceValue === 'function') {
                                  option.rewardValue = getPieceValue(r.specificPiece);
                              }
                              option.enemyFood = node.enemyFood;
                         } else {
                              option.rewardType = 'gold';
                              option.rewardContent = r.gold;
                              option.enemyFood = node.enemyFood;
                         }
                     } else {
                         option.rewardType = 'gold';
                         option.rewardContent = node.rewardCap;
                         const fallbackMinFood = Math.max(15, Math.floor(node.rewardCap * 0.8) + 5);
                         option.enemyFood = node.enemyFood || (fallbackMinFood + Math.floor(Math.random() * fallbackMinFood));
                     }
                 }
                
                const mapDialog = document.getElementById('mapDialog');
                if(mapDialog) mapDialog.close();
                
                if(typeof saveProgress === 'function') saveProgress();
                
                grandMap.moveTo(node.x, node.y);
                
                startLevel(rpgState.level + 1, option);
            } else {
                showAlert("Cannot start battle: Game state not found.");
            }
        };
    }
    
    const moveBtn = document.getElementById('popupMoveBtn');
    if (moveBtn) {
        moveBtn.onclick = () => {
            popup.close();
            if (typeof rpgState !== 'undefined') {
                rpgState.food -= RPGStats.foodLostOnMovement;
                if (typeof updateGoldDisplay === 'function') updateGoldDisplay();
                
                grandMap.moveTo(node.x, node.y);
                
                const mapDialog = document.getElementById('mapDialog');
                if(mapDialog) mapDialog.close();
                
                if(typeof saveProgress === 'function') saveProgress();
                
                if (rpgState.food <= 0) {
                    if (typeof clearProgress === 'function') clearProgress();
                    const overlay = document.getElementById('deathOverlay');
                    if (overlay) {
                        overlay.style.opacity = '1';
                        overlay.style.zIndex = '900';
                    }
                    setTimeout(() => {
                        const gameOverModal = document.getElementById('gameOverDialog');
                        if (gameOverModal) {
                            const gameOverText = gameOverModal.querySelector('p');
                            if (gameOverText) {
                                gameOverText.innerText = "Your food is over";
                            }
                            gameOverModal.showModal();
                        }
                    }, 1000);
                } else {
                    if (typeof showMapModal === 'function') {
                        showMapModal();
                    }
                }
            }
        };
    }
    
    const infoBtn = document.getElementById('popupInfoBtn');
    if (infoBtn) {
        infoBtn.onclick = () => {
            let rewardsText = `<p>No rewards info available.</p>`;
            
            if (node.board === 'Library') {
                rewardsText = `
                    <div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3);">
                        <p style="margin-top:0;">This is a <strong>Library</strong>.</p>
                        <p>Provides <strong>${node.enemyPower} King Experience</strong> instantly upon entering.</p>
                    </div>
                `;
            } else if (node.board === 'Inn') {
                rewardsText = `
                    <div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3);">
                        <p style="margin-top:0;">This is an <strong>Inn</strong>.</p>
                        <p>Provides <strong>${node.enemyPower} Food</strong> instantly upon entering.</p>
                    </div>
                `;
            } else if (node.board === 'Bank') {
                rewardsText = `
                    <div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3);">
                        <p style="margin-top:0;">This is a <strong>Bank</strong>.</p>
                        <p>Provides <strong>${node.enemyPower} Gold</strong> instantly upon entering.</p>
                    </div>
                `;
            } else if (node.board === 'Market') {
                let numItems = node.enemyPower || 6;
                // Ensure shopItems are generated up to the required amount
                if (!node.shopItems) node.shopItems = [];
                
                if (node.shopItems.length < numItems || node.shopItems.includes(null)) {
                    let factories = typeof marketPieceFactories !== 'undefined' ? marketPieceFactories : []; // Default fallback
                    if (node.region && typeof regionFactories !== 'undefined' && regionFactories[node.region]) {
                         factories = regionFactories[node.region];
                    }
                    for(let i=0; i<numItems; i++) {
                        if (node.shopItems[i] !== undefined && node.shopItems[i] !== null) continue;
                        
                        const rand = Math.random();
                        if (rand < 0.25) { // 25% chance for food
                            let goldCost = Math.floor(Math.random() * 10) + 2; // 2 to 11 gold
                            const foodAmount = goldCost * 5;
                            // Discount is applied dynamically when buying
                            if(goldCost < 0) goldCost = 0;
                            if (i < node.shopItems.length) {
                                node.shopItems[i] = { type: 'food', cost: goldCost, amount: foodAmount, bought: false };
                            } else {
                                node.shopItems.push({ type: 'food', cost: goldCost, amount: foodAmount, bought: false });
                            }
                        } else if (rand < 0.50) { // 25% chance for experience
                            let goldCost = Math.floor(Math.random() * 10) + 2; // 2 to 11 gold
                            const expAmount = goldCost;
                            // Discount is applied dynamically when buying
                            if(goldCost < 0) goldCost = 0;
                            if (i < node.shopItems.length) {
                                node.shopItems[i] = { type: 'experience', cost: goldCost, amount: expAmount, bought: false };
                            } else {
                                node.shopItems.push({ type: 'experience', cost: goldCost, amount: expAmount, bought: false });
                            }
                        } else if (factories.length > 0) {
                            const randomFactory = factories[Math.floor(Math.random() * factories.length)];
                            const val = typeof getPieceValue === 'function' ? getPieceValue(randomFactory) : 5;
                            let cost =  Math.floor(val * 5);
                            if(cost < 0) cost = 0;
                            if (i < node.shopItems.length) {
                                node.shopItems[i] = { type: 'unit', factory: randomFactory, cost: cost, value: val, bought: false };
                            } else {
                                node.shopItems.push({ type: 'unit', factory: randomFactory, cost: cost, value: val, bought: false });
                            }
                        } else {
                            if (i < node.shopItems.length) {
                                node.shopItems[i] = { type: 'food', cost: 2, amount: 10, bought: false }; // absolute fallback
                            } else {
                                node.shopItems.push({ type: 'food', cost: 2, amount: 10, bought: false });
                            }
                        }
                    }
                    if(typeof saveProgress === 'function') saveProgress();
                }
                
                // Trim if it exceeds power
                if (node.shopItems.length > numItems) {
                    node.shopItems = node.shopItems.slice(0, numItems);
                    if(typeof saveProgress === 'function') saveProgress();
                }
                
                let shopHtml = `<div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:center; margin-top:10px;">`;
                if (node.shopItems && node.shopItems.length > 0) {
                    node.shopItems.forEach(item => {
                        const opacityStyle = item.bought ? 'opacity: 0.5;' : '';
                        const soldOutText = item.bought ? '<div style="color:red; font-size:10px; font-weight:bold; margin-top:2px;">SOLD</div>' : '';
                        const effectiveCost = Math.max(0, item.cost - (typeof RPGStats !== 'undefined' ? RPGStats.shopDiscout : 0));
                        if (item.type === 'food') {
                            shopHtml += `
                                <div style="background:#fdf6e3; padding:5px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.2); width:70px; text-align:center; box-shadow: 0 2px 4px rgba(0,0,0,0.1); ${opacityStyle}">
                                    <div style="font-size:24px; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3));"><img src="/static/bigMap/foodIcon.png" class="food-icon-responsive" alt="Food" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                    <div style="font-size:10px; font-weight:bold; color:#4e342e; margin-top:2px;">Rations (${item.amount})</div>
                                    <div style="font-size:10px; color:#e5b53e; font-weight:bold; margin-top:2px;">${effectiveCost} <img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                    ${soldOutText}
                                </div>
                            `;
                        } else if (item.type === 'experience') {
                            shopHtml += `
                                <div style="background:#fdf6e3; padding:5px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.2); width:70px; text-align:center; box-shadow: 0 2px 4px rgba(0,0,0,0.1); ${opacityStyle}">
                                    <div style="font-size:24px; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3));"><img src="/static/bigMap/experienceIcon.jpg" class="food-icon-responsive" alt="Experience" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                    <div style="font-size:10px; font-weight:bold; color:#4e342e; margin-top:2px;">Exp (${item.amount})</div>
                                    <div style="font-size:10px; color:#e5b53e; font-weight:bold; margin-top:2px;">${effectiveCost} <img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                    ${soldOutText}
                                </div>
                            `;
                        } else {
                            let iconUrl = '';
                            try {
                                const p = window[item.factory]('white', 0, 0);
                                if (p && p.icon) {
                                    iconUrl = `/static/${p.icon}`;
                                }
                            } catch(e) {}
                            
                            const name = item.factory.replace('Factory', '').replace('rpg', '');
                            
                            const frontLineFacts = typeof frontLineFactories !== 'undefined' ? frontLineFactories : ['rpgPawnFactory'];
                            const isFrontline = frontLineFacts.includes(item.factory);
                            const flagStyle = isFrontline 
                                ? "background: #f0d9b5; border: 1px solid #b58863; color: #4e342e;"
                                : "background: #b58863; border: 1px solid #4e342e; color: #fdf6e3;";
                            const flagText = isFrontline ? 'FRONT' : 'BACK';
                            const flagHtml = `<div style="${flagStyle} font-size: 8px; font-weight: bold; padding: 2px 4px; border-radius: 3px; display: inline-block; margin-top: 2px; font-family: inherit;">${flagText}</div>`;

                            if (iconUrl) {
                                shopHtml += `
                                    <div style="background:#fdf6e3; padding:5px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.2); width:70px; text-align:center; box-shadow: 0 2px 4px rgba(0,0,0,0.1); ${opacityStyle}">
                                        <img src="${iconUrl}" style="width:24px; height:24px; object-fit:contain; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3)); margin: 0 auto; display: block;">
                                        <div style="font-size:10px; font-weight:bold; color:#4e342e; margin-top:2px; word-break:break-all;">${name}</div>
                                        ${flagHtml}
                                        <div style="font-size:10px; color:#e5b53e; font-weight:bold; margin-top:2px;">${effectiveCost} <img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                        ${soldOutText}
                                    </div>
                                `;
                            } else {
                                shopHtml += `
                                    <div style="background:#fdf6e3; padding:5px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.2); width:70px; text-align:center; box-shadow: 0 2px 4px rgba(0,0,0,0.1); ${opacityStyle}">
                                        <span style="font-size:24px; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3));">♟️</span>
                                        <div style="font-size:10px; font-weight:bold; color:#4e342e; margin-top:2px; word-break:break-all;">${name}</div>
                                        ${flagHtml}
                                        <div style="font-size:10px; color:#e5b53e; font-weight:bold; margin-top:2px;">${effectiveCost} <img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" style="height: 2em; width: 2em; vertical-align: middle;"></div>
                                        ${soldOutText}
                                    </div>
                                `;
                            }
                        }
                    });
                } else {
                    shopHtml += `<p style="color:#4e342e; width:100%;">No items available.</p>`;
                }
                shopHtml += `</div>`;

                rewardsText = `
                    <div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3);">
                        <p style="margin-top:0;">This is a <strong>Mercenary Market</strong>.</p>
                        <p>Available items:</p>
                        ${shopHtml}
                    </div>
                `;
            } else if (node.rewards) {
                const r = node.rewards;
                const rosterFull = typeof rpgState !== 'undefined' && rpgState.playerRoster && rpgState.playerRoster.length >= 24;
                const hasPiece = r.pieces && r.pieces.length > 0;
                
                rewardsText = `
                    <div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3);">
                `;
                
                if (hasPiece && !rosterFull) {
                     rewardsText += `<p style="margin-top:0;"><strong>Unit:</strong> ${r.specificPiece ? r.specificPiece.replace('Factory','') : 'Unknown'} ♟️</p>`;
                } else {
                     rewardsText += `<p style="margin-top:0;"><strong>Gold:</strong> ${r.gold} <img src="/static/bigMap/goldIcon.jpg" class="food-icon-responsive" alt="Gold" style="height: 2em; width: 2em; vertical-align: middle;"></p>`;
                     if (hasPiece) {
                         // If roster is full, they still see the unit they missed or it just falls back to gold?
                         // Actually, if roster is full, they get gold instead. Let's just show Gold.
                     }
                }
                rewardsText += `</div>`;
            }
            
            let popupTitle = 'Reward Information';
            if (node.board === 'Market') popupTitle = 'Market Information';
            if (node.board === 'Library') popupTitle = 'Library Information';
            if (node.board === 'Inn') popupTitle = 'Inn Information';
            if (node.board === 'Bank') popupTitle = 'Bank Information';
            
            popup.innerHTML = `
                <h3 style="color:${node.board === 'Market' ? '#f57f17' : (node.board === 'Library' ? '#3e2723' : (node.board === 'Inn' ? '#e65100' : (node.board === 'Bank' ? '#f57f17' : '#0277bd')))}; border-bottom: 2px solid ${node.board === 'Market' ? '#f57f17' : (node.board === 'Library' ? '#3e2723' : (node.board === 'Inn' ? '#e65100' : (node.board === 'Bank' ? '#f57f17' : '#0277bd')))}; padding-bottom: 5px;">${popupTitle}</h3>
                ${rewardsText}
                <div style="margin-top:15px; padding-top:15px; border-top: 1px solid rgba(93, 64, 55, 0.3);">
                    <button onclick="document.getElementById('mapCellPopup').remove()" style="padding: 8px 16px; background:#e6d5ac; border:2px solid #5d4037; color:#4e342e; border-radius:4px; cursor:pointer; font-weight:normal; letter-spacing: 1px; font-family: 'Lilita One', cursive;">Close</button>
                </div>
            `;
        };
    }
    
    const enemyBtn = document.getElementById('popupEnemyBtn');
    if (enemyBtn) {
        enemyBtn.onclick = () => {
            let enemiesHtml = `<div style="text-align:left; background:rgba(230, 213, 172, 0.5); padding:15px; border-radius:4px; border: 1px solid rgba(93, 64, 55, 0.3); max-height:300px; overflow-y:auto; display:flex; flex-wrap:wrap; gap:10px; justify-content:center;">`;
            
            // If the node doesn't have an army generated yet, generate it temporarily for preview
            let previewArmy = node.customArmy || node.army;
            if (!previewArmy || previewArmy.length === 0) {
                if (typeof generateRandomArmy === 'function') {
                    const result = generateRandomArmy(node.enemyPower || 5, true, node.region);
                    if (result && result.army) {
                        previewArmy = result.army;
                    }
                }
            }

            if (previewArmy && previewArmy.length > 0) {
                previewArmy.forEach(pieceData => {
                    const pieceFactory = typeof pieceData === 'object' && pieceData !== null ? pieceData.factory : pieceData;
                    
                    // Try to get icon
                    let iconUrl = '';
                    try {
                        const p = window[pieceFactory]('black', 0, 0);
                        if (p && p.icon) {
                            iconUrl = `/static/${p.icon}`;
                        }
                    } catch(e) {
                        console.warn('Could not load piece for enemy preview:', pieceFactory);
                    }
                    
                    const name = pieceFactory.replace('Factory', '');
                    if (iconUrl) {
                        enemiesHtml += `
                            <div style="display:flex; flex-direction:column; align-items:center; background:#fdf6e3; padding:5px; border-radius:4px; width:70px; border: 1px solid rgba(93, 64, 55, 0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                                <img src="${iconUrl}" style="width:40px; height:40px; object-fit:contain; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3));">
                                <span style="font-size:10px; text-align:center; word-break:break-all; color:#4e342e; font-weight:bold; margin-top:2px;">${name}</span>
                            </div>
                        `;
                    } else {
                        enemiesHtml += `
                            <div style="display:flex; flex-direction:column; align-items:center; background:#fdf6e3; padding:5px; border-radius:4px; width:70px; border: 1px solid rgba(93, 64, 55, 0.2); box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                                <span style="font-size:24px; filter:drop-shadow(1px 1px 2px rgba(0,0,0,0.3));">♟️</span>
                                <span style="font-size:10px; text-align:center; word-break:break-all; color:#4e342e; font-weight:bold; margin-top:2px;">${name}</span>
                            </div>
                        `;
                    }
                });
            } else {
                enemiesHtml += `<p style="color:#4e342e;">No enemy info available.</p>`;
            }
            enemiesHtml += `</div>`;
            
            popup.innerHTML = `
                <h3 style="color:#7b1fa2; border-bottom: 2px solid #7b1fa2; padding-bottom: 5px;">Enemy Army</h3>
                ${enemiesHtml}
                <div style="margin-top:15px; padding-top:15px; border-top: 1px solid rgba(93, 64, 55, 0.3);">
                    <button onclick="document.getElementById('mapCellPopup').remove()" style="padding: 8px 16px; background:#e6d5ac; border:2px solid #5d4037; color:#4e342e; border-radius:4px; cursor:pointer; font-weight:normal; letter-spacing: 1px; font-family: 'Lilita One', cursive;">Close</button>
                </div>
            `;
        };
    }
}

// Make sure it is globally available
window.showMapModal = showMapModal;
