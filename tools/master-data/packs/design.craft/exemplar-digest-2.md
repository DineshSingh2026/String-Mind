# Exemplar digest 2 of 2: polished pages (trimmed)

Licence: MIT and Apache-2.0 (attribution: KalnRangelov/landing-page-training-data = MIT; Sweaterdog/website-html-2k = Apache-2.0)

Source: Hugging Face datasets KalnRangelov/landing-page-training-data, Sweaterdog/website-html-2k. Licences: KalnRangelov/landing-page-training-data = mit; Sweaterdog/website-html-2k = apache-2.0 (attribution required). Selected 2026-11-27.
Extractive compilation: each page below is an original page, trimmed for length (CSS and markup cut, scripts and long SVG paths removed). Most are AI-generated and imperfect: study the visual treatments (hero, cards, gradients, shadows, spacing) and apply them in your own markup, never copy text or markup verbatim, and still follow every playbook rule (accessibility, tokens, self-contained).

---

## landing-page-171: Create a landing page for a VR arcade called Cobalt. Use a dark theme with neon accents an

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40.5, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Cobalt | Neon VR Arcade</title><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"><style>
 :root {
 --bg-dark: #0a0e17;
 --neon-blue: #00f3ff;
 --neon-purple: #b967ff;
 --text-light: #f0f8ff;
 --text-glow: rgba(0, 243, 255, 0.7);
 --glass: rgba(255, 255, 255, 0.05);
 --glass-border: rgba(255, 255, 255, 0.1);
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 font-family: -apple-system, system-ui, sans-serif;
 }
 body {
 background: var(--bg-dark);
 color: var(--text-light);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container {
 width: 100%;
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 20px;
 }
 header {
 padding: 25px 0;
 position: relative;
 z-index: 100;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-size: 2rem;
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon-blue), var(--neon-purple));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 text-shadow: 0 0 15px var(--text-glow);
 }
 .nav-links {
 display: flex;
 gap: 30px;
 }
 .nav-links a {
 color: var(--text-light);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s, text-shadow 0.3s;
 }
 .nav-links a:hover {
 color: var(--neon-blue);
 text-shadow: 0 0 8px var(--text-glow);
 }
 .btn {
 display: inline-block;
 background: linear-gradient(90deg, var(--neon-blue), var(--neon-purple));
 color: var(--bg-dark);
 padding: 12px 28px;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 700;
 letter-spacing: 0.5px;
 box-shadow: 0 0 20px rgba(0, 243, 255, 0.4);
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 0 30px rgba(0, 243, 255, 0.6);
 }
 .hero {
 padding: 80px 0;
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 60px;
 align-items: center;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.1;
 margin-bottom: 20px;
 background: linear-gradient(90deg, var(--neon-blue), #ffffff);
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 margin-bottom: 30px;
 opacity: 0.9;
 }
 .hero-image {
 background: linear-gradient(135deg, var(--neon-blue), var(--neon-purple));
 border-radius: 20px;
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 box-shadow: 0 20px 40px rgba(0, 243, 255, 0.2);
 animation: pulse 4s infinite alternate;
 }
 @keyframes pulse {
 0% { box-shadow: 0 20px 40px rgba(0, 243, 255, 0.2); }
 100% { box-shadow: 0 20px 60px rgba(185, 103, 255, 0.4); }
 }
 .hero-image i {
 font-size: 8rem;
 color: rgba(255, 255, 255, 0.9);
 }
 section {
 padding: 80px 0;
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 margin-bottom: 50px;
 color: var(--neon-blue);
 text-shadow: 0 0 10px var(--text-glow);
 }
 .features-grid {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
 gap: 30px;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">COBALT</div><div class="nav-links"><a href="#features">Experiences</a><a href="#testimonials">Reviews</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a></div><a href="#book" class="btn">Book Now</a></nav></div></header><main><section class="hero-section"><div class="container"><div class="hero"><div class="hero-text"><h1>Step Into The Neon Grid</h1><p>At Cobalt, we merge cutting-edge virtual reality with immersive social gameplay. Explore dozens of worlds, compete with friends, and experience the future of entertainment.</p><a href="#explore" class="btn">Explore Experiences <i class="fas fa-arrow-right"></i></a></div><div class="hero-image"><i class="fas fa-vr-cardboard"></i></div></div></div></section><section id="features"><div class="container"><h2 class="section-title">Why Choose Cobalt?</h2><div class="features-grid"><div class="feature-card"><div class="feature-icon"><i class="fas fa-globe-americas"></i></div><h3>Global Arenas</h3><p>Massive multiplayer maps with real-time physics and interactive environments.</p></div><div class="feature-card"><div class="feature-icon"><i class="fas fa-tshirt"></i></div><h3>Haptic Suits</h3><p>Full-body haptic feedback vests that let you feel every impact and explosion.</p></div><div class="feature-card"><div class="feature-icon"><i class="fas fa-users"></i></div><h3>Social VR</h3><p>Private party rooms and cross-platform play to connect with friends anywhere.</p></div><div class="feature-card"><div class="feature-icon"><i class="fas fa-sync-alt"></i></div><h3>Weekly Updates</h3><p>New games, challenges, and events added every week. Never run out of adventures.</p></div></div></div></section><section id="testimonials"><div class="container"><h2 class="section-title">Player Stories</h2><div class="testimonials"><div class="testimonial-card"><div class="testimonial-text">
 "I've been to a lot of VR spots, but Cobalt is on another level. The arena battles had my heart racing for hours!"
 </div>
<!-- ...rest omitted -->
```

## website-html-173: Demonstrate how to build a 'weather card' that changes based on API data.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 27.5, rendered check score 63%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Dynamic Weather Card</title><style>
 body {
 display: flex;
 justify-content: center;
 align-items: center;
 min-height: 100vh;
 background-color: #f0f2f5;
 margin: 0;
 }
 /* --- BASE CARD STYLES --- */
 .card-container {
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 width: 320px;
 padding: 2.5rem;
 border-radius: 24px;
 color: white;
 text-align: center;
 box-shadow: 0 15px 35px rgba(0,0,0,0.1);
 /* This transition is key! It animates the background change */
 transition: all 0.6s cubic-bezier(0.25, 0.8, 0.25, 1);
 background: #8e9eab; /* Default Grey */
 position: relative;
 overflow: hidden;
 }
 /* --- DYNAMIC WEATHER THEMES --- */
 /* 1. Sunny Theme */
 .card-container.sunny {
 background: linear-gradient(135deg, #FFD700 0%, #FF8C00 100%);
 box-shadow: 0 20px 40px rgba(255, 140, 0, 0.3);
 }
 /* 2. Rainy Theme */
 .card-container.rainy {
 background: linear-gradient(135deg, #00c6fb 0%, #005bea 100%);
 box-shadow: 0 20px 40px rgba(0, 91, 234, 0.3);
 }
 /* 3. Cloudy Theme */
 .card-container.cloudy {
 background: linear-gradient(135deg, #6D6027 0%, #D3CBB8 100%); /* Moody grey/brown */
 background: linear-gradient(135deg, #636363 0%, #a2ab58 100%);
 box-shadow: 0 20px 40px rgba(99, 99, 99, 0.3);
 }
 /* 4. Clear Night Theme */
 .card-container.night {
 background: linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%);
 box-shadow: 0 20px 40px rgba(32, 58, 67, 0.5);
 }
 /* Typography & Layout */
 .city-name {
 margin: 0;
 font-size: 1.5rem;
 font-weight: 600;
 letter-spacing: 1px;
 text-transform: uppercase;
 }
 .weather-body {
 margin: 2rem 0;
 }
 .icon-container {
 font-size: 5rem;
 margin-bottom: 10px;
 /* Add a subtle animation to the icon */
 animation: float 3s ease-in-out infinite;
 }
 .temperature {
 font-size: 4rem;
 font-weight: 700;
 margin: 0;
 }
 .description {
 font-size: 1.2rem;
 font-weight: 300;
 text-transform: capitalize;
 }
 /* Button Styling */
 #refreshBtn {
 margin-top: 2rem;
 padding: 12px 24px;
 border: none;
 border-radius: 50px;
 background: rgba(255,255,255,0.2);
 color: white;
 font-size: 1rem;
 cursor: pointer;
 backdrop-filter: blur(5px);
 transition: background 0.3s;
 }
 #refreshBtn:hover {
 background: rgba(255,255,255,0.4);
 }
 @keyframes float {
 0% { transform: translateY(0px); }
 50% { transform: translateY(-10px); }
 100% { transform: translateY(0px); }
 }
 </style></head><body><div class="card-container" id="weatherCard"><h2 class="city-name" id="city">Loading...</h2><div class="weather-body"><div class="icon-container" id="icon">⌛</div><h1 class="temperature" id="temp">--°</h1></div><p class="description" id="desc">Fetching data...</p><button id="refreshBtn">Simulate New Weather</button></div></body></html>
```

## landing-page-195: Create a landing page for a board game café called Nimbus Dynamics. Use a nature-inspired 

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40.5, rendered check score 38%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Nimbus Dynamics | Board Game Café</title><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"><style>
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
 line-height: 1.6;
 color: #2c3e2f;
 background-color: #f9f7f2;
 overflow-x: hidden;
 }
 .container {
 width: 100%;
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 20px;
 }
 header {
 padding: 1.5rem 0;
 position: relative;
 z-index: 100;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-size: 1.8rem;
 font-weight: 700;
 color: #3a5a40;
 text-decoration: none;
 display: flex;
 align-items: center;
 gap: 10px;
 }
 .logo i {
 color: #588157;
 }
 .nav-links {
 display: flex;
 gap: 2rem;
 }
 .nav-links a {
 text-decoration: none;
 color: #3a5a40;
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: #a3b18a;
 }
 .hero {
 min-height: 85vh;
 display: flex;
 align-items: center;
 position: relative;
 margin-top: -80px;
 padding-top: 100px;
 }
 .hero-content {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 3rem;
 align-items: center;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.1;
 color: #344e41;
 margin-bottom: 1.5rem;
 }
 .hero-text p {
 font-size: 1.2rem;
 color: #5a7160;
 margin-bottom: 2rem;
 max-width: 90%;
 }
 .btn {
 display: inline-block;
 background: linear-gradient(135deg, #588157, #3a5a40);
 color: white;
 padding: 0.9rem 2rem;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 600;
 box-shadow: 0 8px 20px rgba(88, 129, 87, 0.3);
 transition: transform 0.3s, box-shadow 0.3s;
 border: none;
 cursor: pointer;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 12px 25px rgba(88, 129, 87, 0.4);
 }
 .card-stack {
 position: relative;
 height: 400px;
 }
 .card {
 position: absolute;
 width: 280px;
 background: white;
 border-radius: 20px;
 padding: 2rem;
 box-shadow: 0 15px 35px rgba(0, 0, 0, 0.08);
 transition: transform 0.5s ease;
 }
 .card:nth-child(1) {
 top: 0;
 left: 0;
 transform: rotate(-5deg);
 z-index: 3;
 background: linear-gradient(145deg, #ffffff, #f0f0f0);
 }
 .card:nth-child(2) {
 top: 30px;
 left: 60px;
 transform: rotate(2deg);
 z-index: 2;
 background: linear-gradient(145deg, #f8f8f8, #e8e8e8);
 }
 .card:nth-child(3) {
 top: 60px;
 left: 120px;
 z-index: 1;
 background: linear-gradient(145deg, #f0f0f0, #e0e0e0);
 }
 .card h3 {
 color: #3a5a40;
 margin-bottom: 1rem;
 font-size: 1.4rem;
 }
 .card p {
 color: #5a7160;
 font-size: 0.95rem;
 }
 .card i {
 color: #a3b18a;
 font-size: 2rem;
 margin-bottom: 1rem;
 }
 section {
 padding: 5rem 0;
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 color: #344e41;
 margin-bottom: 3rem;
 }
 .comparison {
 background-color: #f1f7ed;
 border-radius: 30px;
 padding: 3rem;
 box-shadow: 0 20px 40px rgba(163, 177, 138, 0.1);
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><a href="#" class="logo"><i class="fas fa-leaf"></i> Nimbus Dynamics</a><div class="nav-links"><a href="#games">Games</a><a href="#menu">Menu</a><a href="#events">Events</a><a href="#visit">Visit</a></div></nav></div></header><section class="hero"><div class="container"><div class="hero-content"><div class="hero-text"><h1>Where Strategy Meets Serenity</h1><p>Discover a lush oasis for board game enthusiasts. At Nimbus Dynamics, we blend nature's calm with the thrill of gameplay. Explore our curated library of 500+ games, artisanal drinks, and cozy nooks.</p><a href="#visit" class="btn">Plan Your Visit</a></div><div class="card-stack"><div class="card"><i class="fas fa-users"></i><h3>Community Tables</h3><p>Join fellow gamers at our dedicated community tables or reserve a private pod for your group.</p></div><div class="card"><i class="fas fa-seedling"></i><h3>Organic Menu</h3><p>Enjoy locally-sourced snacks, craft coffees, and herbal teas that complement your game night.</p></div><div class="card"><i class="fas fa-dice"></i><h3>Expert Guides</h3><p>Our game gurus are here to teach rules, recommend titles, and ensure everyone has a great time.</p></div></div></div></div></section><section id="comparison"><div class="container"><h2 class="section-title">Choose Your Experience</h2><div class="comparison"><table><thead><tr><th>Feature</th><th>Standard Visit</th><th>Member Perks</th><th>Event Package</th></tr></thead><tbody><tr><td>Game Access</td><td class="check">✓ 300+ Games</td><td class="check">✓ Full Library (500+)</td><td class="check">✓ Full Library + New Releases</td></tr><tr><td>Time Limit</td><td>3 Hours</td><td class="check">Unlimited</td><td class="check">4-Hour Session</td></tr><tr><td>Food & Drink</td><td>Menu Purchase</td><td class="check">10% Discount</td><td class="check">Custom Catering Options</td></tr><tr><td>Reservations</td><td>First-Come</td><td class="check">Priority Booking</td><td class="check">Private Room Guaranteed</td></tr><tr><td>Price</td>
<!-- ...rest omitted -->
```

## website-html-264: Create an interactive HTML/JS visualization of the Doppler effect, showing how wavefronts 

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 26.5, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Interactive Doppler Effect Laboratory</title><style>
 :root {
 --bg-color: #121212;
 --panel-color: #1e1e1e;
 --text-color: #e0e0e0;
 --accent-color: #00bcd4;
 --source-color: #ffeb3b;
 --wave-color: rgba(0, 188, 212, 0.5);
 }
 body {
 margin: 0;
 padding: 0;
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 background-color: var(--bg-color);
 color: var(--text-color);
 display: flex;
 flex-direction: column;
 align-items: center;
 height: 100vh;
 overflow: hidden;
 }
 header {
 text-align: center;
 padding: 1rem;
 background-color: var(--panel-color);
 width: 100%;
 box-shadow: 0 2px 10px rgba(0,0,0,0.5);
 z-index: 10;
 }
 h1 { margin: 0; font-weight: 300; letter-spacing: 1px; }
 p { margin: 5px 0 0 0; font-size: 0.9rem; opacity: 0.8; }
 #canvas-container {
 position: relative;
 flex-grow: 1;
 width: 100%;
 display: flex;
 justify-content: center;
 align-items: center;
 overflow: hidden;
 }
 canvas {
 background: radial-gradient(circle at center, #1a1a1a 0%, #000000 100%);
 box-shadow: 0 0 20px rgba(0,0,0,0.5);
 }
 #controls {
 background-color: var(--panel-color);
 width: 100%;
 padding: 15px 0;
 display: flex;
 justify-content: center;
 gap: 40px;
 box-shadow: 0 -2px 10px rgba(0,0,0,0.5);
 z-index: 10;
 flex-wrap: wrap;
 }
 .control-group {
 display: flex;
 flex-direction: column;
 align-items: center;
 min-width: 200px;
 }
 label {
 margin-bottom: 8px;
 font-size: 0.9rem;
 font-weight: 600;
 color: var(--accent-color);
 }
 input[type=range] {
 width: 100%;
 cursor: pointer;
 }
 .value-display {
 font-family: 'Courier New', monospace;
 font-size: 0.85rem;
 margin-top: 5px;
 color: #fff;
 }
 button {
 padding: 10px 20px;
 background-color: var(--accent-color);
 border: none;
 border-radius: 4px;
 color: #000;
 font-weight: bold;
 cursor: pointer;
 transition: transform 0.1s, opacity 0.2s;
 }
 button:hover { opacity: 0.9; }
 button:active { transform: scale(0.95); }
 .mach-indicator {
 position: absolute;
 top: 20px;
 right: 20px;
 background: rgba(0, 0, 0, 0.7);
 padding: 10px;
 border-radius: 5px;
 border: 1px solid var(--accent-color);
 pointer-events: none;
 }
 </style></head><body><header><h1>Doppler Effect Visualization</h1><p>Observe how wavefronts compress (blueshift) and expand (redshift) based on source velocity.</p></header><div id="canvas-container"><canvas id="dopplerCanvas"></canvas><div class="mach-indicator">
 Mach: <span id="machDisplay">0.00</span></div></div><div id="controls"><div class="control-group"><label for="speedSlider">Source Velocity (Vs)</label><input type="range" id="speedSlider" min="0" max="5" step="0.1" value="1.5"><div class="value-display">Speed: <span id="speedValue">1.5</span> (Wave Speed = 2.0)</div></div><div class="control-group"><label for="freqSlider">Emission Frequency</label><input type="range" id="freqSlider" min="5" max="60" step="1" value="20"><div class="value-display">Frequency: <span id="freqValue">20</span> ticks</div></div><div class="control-group" style="justify-content: center;"><button id="toggleBtn">Pause Simulation</button></div></div></body></html>
```

## website-html-265: Develop an HTML/JS simulation of orbital transfer maneuvers (Hohmann transfer) between Ear

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 26.5, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Hohmann Transfer Orbit Simulation</title><style>
 :root {
 --bg-color: #0b0d10;
 --panel-color: #161b22;
 --text-color: #c9d1d9;
 --accent-color: #58a6ff;
 --earth-color: #2f81f7;
 --mars-color: #ff7b72;
 --sun-color: #d2a8ff;
 }
 body {
 margin: 0;
 padding: 0;
 background-color: var(--bg-color);
 color: var(--text-color);
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 display: flex;
 flex-direction: column;
 align-items: center;
 height: 100vh;
 overflow: hidden;
 }
 header {
 width: 100%;
 padding: 1rem;
 text-align: center;
 background-color: var(--panel-color);
 border-bottom: 1px solid #30363d;
 box-shadow: 0 4px 6px rgba(0,0,0,0.3);
 }
 h1 { margin: 0; font-size: 1.5rem; color: var(--accent-color); }
 p { margin: 0.5rem 0 0; font-size: 0.9rem; opacity: 0.8; }
 #container {
 position: relative;
 flex-grow: 1;
 width: 100%;
 display: flex;
 justify-content: center;
 align-items: center;
 }
 canvas {
 background: radial-gradient(circle at center, #1b1f27 0%, #000000 100%);
 box-shadow: 0 0 20px rgba(0,0,0,0.5);
 border-radius: 4px;
 }
 #ui-layer {
 position: absolute;
 top: 20px;
 left: 20px;
 width: 300px;
 background-color: rgba(22, 27, 34, 0.9);
 padding: 15px;
 border-radius: 8px;
 border: 1px solid #30363d;
 backdrop-filter: blur(5px);
 }
 .stat-row {
 display: flex;
 justify-content: space-between;
 margin-bottom: 8px;
 font-size: 0.9rem;
 }
 .stat-value { font-family: 'Courier New', monospace; font-weight: bold; color: var(--accent-color); }
 .success { color: #7ee787; }
 .fail { color: #ff7b72; }
 .waiting { color: #e3b341; }
 #controls {
 margin-top: 15px;
 padding-top: 15px;
 border-top: 1px solid #30363d;
 display: flex;
 flex-direction: column;
 gap: 10px;
 }
 button {
 background-color: #238636;
 color: white;
 border: none;
 padding: 10px;
 border-radius: 6px;
 cursor: pointer;
 font-weight: bold;
 transition: background 0.2s;
 }
 button:hover { background-color: #2ea043; }
 button:disabled { background-color: #30363d; cursor: not-allowed; opacity: 0.6; }
 button#reset-btn { background-color: #da3633; }
 button#reset-btn:hover { background-color: #f85149; }
 .slider-container {
 display: flex;
 flex-direction: column;
 gap: 5px;
 }
 input[type=range] { width: 100%; cursor: pointer; }
 #message-box {
 margin-top: 10px;
 text-align: center;
 font-weight: bold;
 min-height: 1.2em;
 }
 </style></head><body><header><h1>Orbital Mechanics: Hohmann Transfer</h1><p>Simulating an energy-efficient transfer between Earth and Mars using Keplerian physics.</p></header><div id="container"><canvas id="simCanvas"></canvas><div id="ui-layer"><div class="stat-row"><span>Mission Status:</span><span id="status-display" class="waiting">WAITING</span></div><div class="stat-row"><span>Current Phase Angle:</span><span id="phase-angle">0.00°</span></div><div class="stat-row"><span>Required Angle:</span><span id="required-angle">44.00°</span></div><div class="stat-row"><span>Time Scale:</span><span id="time-scale-display">1.0x</span></div><div id="message-box">Wait for the window...</div><div id="controls"><div class="slider-container"><label for="speed-slider">Simulation Speed</label><input type="range" id="speed-slider" min="0" max="5" step="0.1" value="1"></div><button id="launch-btn">LAUNCH MISSION</button><button id="reset-btn">RESET SIMULATION</button></div></div></div></body></html>
```

## website-html-249: Show how to build a 'page'.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 27, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>My Professional Portfolio</title><meta name="description" content="A tutorial page demonstrating HTML5, CSS3, and JavaScript."><style>
 /* 1. Variables: Define colors once, use everywhere. */
 :root {
 --primary-color: #3b82f6;
 --text-color: #1f2937;
 --bg-color: #ffffff;
 --card-bg: #f3f4f6;
 --transition-speed: 0.3s;
 }
 /* Dark Mode Variables */
 [data-theme="dark"] {
 --text-color: #f3f4f6;
 --bg-color: #111827;
 --card-bg: #1f2937;
 }
 /* 2. Global Reset: Remove default browser spacing */
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 background-color: var(--bg-color);
 color: var(--text-color);
 line-height: 1.6;
 transition: background-color var(--transition-speed), color var(--transition-speed);
 }
 /* 3. Layout Utilities */
 .container {
 max-width: 1100px;
 margin: 0 auto;
 padding: 0 20px;
 }
 /* 4. Navigation (Flexbox) */
 header {
 background-color: var(--card-bg);
 padding: 1rem 0;
 box-shadow: 0 2px 5px rgba(0,0,0,0.1);
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-size: 1.5rem;
 font-weight: bold;
 color: var(--primary-color);
 }
 .nav-links {
 list-style: none;
 display: flex;
 gap: 20px;
 }
 .nav-links a {
 text-decoration: none;
 color: var(--text-color);
 font-weight: 500;
 }
 .nav-links a:hover {
 color: var(--primary-color);
 }
 /* 5. Hero Section */
 .hero {
 text-align: center;
 padding: 100px 20px;
 }
 .hero h1 {
 font-size: 3rem;
 margin-bottom: 1rem;
 }
 .hero p {
 font-size: 1.2rem;
 margin-bottom: 2rem;
 max-width: 600px;
 margin-left: auto;
 margin-right: auto;
 }
 .btn {
 display: inline-block;
 background-color: var(--primary-color);
 color: white;
 padding: 10px 30px;
 border-radius: 5px;
 text-decoration: none;
 transition: transform 0.2s;
 }
 .btn:hover {
 transform: translateY(-3px);
 opacity: 0.9;
 }
 /* 6. Grid Section */
 .features {
 padding: 50px 0;
 }
 .grid-layout {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
 gap: 20px;
 }
 .card {
 background-color: var(--card-bg);
 padding: 20px;
 border-radius: 8px;
 border-left: 5px solid var(--primary-color);
 }
 /* 7. Footer */
 footer {
 text-align: center;
 padding: 2rem;
 margin-top: 50px;
 border-top: 1px solid var(--card-bg);
 font-size: 0.9rem;
 }
 /* 8. Toggle Button Styling */
 #theme-toggle {
 background: none;
 border: 2px solid var(--text-color);
 color: var(--text-color);
 padding: 5px 10px;
 cursor: pointer;
 border-radius: 5px;
 font-weight: bold;
 }
 </style></head><body><header><div class="container"><nav><div class="logo">BuilderOne</div><ul class="nav-links"><li><a href="#home">Home</a></li><li><a href="#features">Features</a></li><li><a href="#contact">Contact</a></li><li><button id="theme-toggle">Dark Mode</button></li></ul></nav></div></header><main><section id="home" class="hero"><div class="container"><h1>Welcome to Web Architecture</h1><p>You are looking at a semantic, accessible, and responsive web page built from first principles.</p><a href="#" class="btn" onclick="alert('You clicked the Call to Action!'); return false;">Get Started</a></div></section><section id="features" class="features"><div class="container"><div class="grid-layout"><article class="card"><h3>Semantic HTML</h3><p>Using the correct tags (header, main, article) helps search engines understand your content.</p></article><article class="card"><h3>Modern CSS</h3><p>Utilizing Flexbox and Grid allows for complex layouts that adapt to screen sizes automatically.</p></article><article class="card"><h3>Vanilla JS</h3><p>Understanding the core language is essential before moving to frameworks like React or Vue.</p></article></div></div></section></main><footer><p>&copy; 2023 Comprehensive Web Tutorial. Built with effort.</p></footer></body></html>
```

## website-html-215: Explain how to use CSS `perspective` to create a 3D folding brochure animation.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 27, rendered check score 44%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>3D Folding Brochure Animation</title><style>
 /* 
 RESET & BASIC SETUP 
 Just making things look nice before we do the heavy lifting.
 */
 body {
 display: flex;
 justify-content: center;
 align-items: center;
 min-height: 100vh;
 background-color: #2c3e50;
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 margin: 0;
 overflow: hidden; /* Prevents scrollbars during rotation */
 }
 /* 
 1. THE SCENE (The Camera)
 This container holds the perspective. 
 1000px is a standard "viewer distance". 
 Lower = more dramatic/distorted. Higher = flatter.
 */
 .scene {
 perspective: 1500px; 
 width: 900px;
 height: 500px;
 display: flex;
 justify-content: center;
 align-items: center;
 }
 /* 
 2. THE BROCHURE WRAPPER
 This holds our three panels.
 Crucial Property: transform-style: preserve-3d.
 This ensures the children (panels) render in 3D space, not flat.
 */
 .brochure {
 position: relative;
 width: 300px; /* Width of ONE panel */
 height: 500px;
 transform-style: preserve-3d;
 /* We will animate the whole brochure slightly for better viewing angles */
 transition: transform 1s ease-in-out;
 }
 /* 
 3. SHARED PANEL STYLES
 All panels share these traits.
 Backface-visibility: hidden is often used to hide the back,
 but for a paper effect, we often want to see the back (if we styled it).
 Here, we keep it visible.
 */
 .panel {
 position: absolute;
 top: 0;
 left: 0;
 width: 100%;
 height: 100%;
 background: linear-gradient(135deg, #ffffff 0%, #f0f0f0 100%);
 padding: 30px;
 box-sizing: border-box;
 box-shadow: inset 0 0 20px rgba(0,0,0,0.05); /* Paper texture feel */
 border: 1px solid #ddd;
 /* Text styling */
 color: #333;
 font-size: 1rem;
 line-height: 1.6;
 /* IMPORTANT: Preserve 3d for children of panels if needed */
 transform-style: preserve-3d;
 /* Smooth animation for the folding action */
 transition: transform 1s cubic-bezier(0.25, 1, 0.5, 1), box-shadow 1s;
 }
 /* 
 4. THE CENTER PANEL
 This is our anchor. It sits at z=0.
 */
 .panel-center {
 z-index: 2; /* Keeps it visually consistent */
 /* No transformation needed for the center, it's the base */
 }
 /* 
 5. THE LEFT PANEL
 The Logic:
 - Origin: right center (The hinge is on the right side of this panel).
 - Position: It needs to start to the left of the center panel.
 Since panels are absolute, we use transform: translateX(-100%).
 */
 .panel-left {
 transform-origin: right center;
 transform: translateX(-100%);
 z-index: 3; /* Must be on top when folded */
 background: linear-gradient(135deg, #fff5f5 0%, #ffe0e0 100%); /* Slight red tint */
 }
/* ...rest of CSS omitted */</style></head><body><div class="scene"><div class="brochure"><div class="panel panel-left"><span class="logo">💡</span><h2>Strategy</h2><p>We begin by analyzing the core requirements. The left panel represents the past and the foundation of our project.</p><p>It folds inward, overlapping the center.</p></div><div class="panel panel-center"><span class="logo">🚀</span><h2>Execution</h2><p>This is the core of the brochure. It remains stationary while the wings fold around it.</p><p><strong>Hover over this area</strong> to see the CSS perspective engine in action.</p></div><div class="panel panel-right"><span class="logo">📈</span><h2>Results</h2><p>The right panel signifies the outcome. Notice how the lighting (box-shadow) reacts when the fold occurs.</p><p>It creates a realistic paper simulation.</p></div></div></div><div class="instruction">Hover over the brochure to fold it</div></body></html>
```

## website-html-271: Write an HTML/JS visualization of the geometric optics of a telescope, showing ray paths f

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 25.5, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Keplerian Telescope Ray Tracer</title><style>
 :root {
 --bg-color: #1a1a1a;
 --text-color: #e0e0e0;
 --accent-color: #4CAF50;
 --panel-bg: #2d2d2d;
 }
 body {
 margin: 0;
 padding: 0;
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 background-color: var(--bg-color);
 color: var(--text-color);
 display: flex;
 flex-direction: column;
 align-items: center;
 height: 100vh;
 overflow: hidden;
 }
 header {
 padding: 20px;
 text-align: center;
 background-color: var(--panel-bg);
 width: 100%;
 box-shadow: 0 2px 10px rgba(0,0,0,0.5);
 z-index: 10;
 }
 h1 { margin: 0; font-size: 1.5rem; letter-spacing: 1px; }
 p { margin: 5px 0 0; font-size: 0.9rem; color: #aaa; }
 #main-container {
 position: relative;
 flex-grow: 1;
 width: 100%;
 display: flex;
 justify-content: center;
 align-items: center;
 }
 canvas {
 background: radial-gradient(circle at center, #252525 0%, #1a1a1a 100%);
 box-shadow: inset 0 0 50px rgba(0,0,0,0.5);
 }
 #controls {
 position: absolute;
 bottom: 20px;
 left: 50%;
 transform: translateX(-50%);
 background-color: rgba(45, 45, 45, 0.95);
 padding: 20px;
 border-radius: 12px;
 border: 1px solid #444;
 display: flex;
 gap: 30px;
 backdrop-filter: blur(5px);
 box-shadow: 0 10px 30px rgba(0,0,0,0.5);
 }
 .control-group {
 display: flex;
 flex-direction: column;
 min-width: 150px;
 }
 label {
 font-size: 0.85rem;
 margin-bottom: 8px;
 font-weight: 600;
 color: #ccc;
 }
 input[type="range"] {
 -webkit-appearance: none;
 width: 100%;
 height: 6px;
 background: #555;
 border-radius: 3px;
 outline: none;
 }
 input[type="range"]::-webkit-slider-thumb {
 -webkit-appearance: none;
 width: 18px;
 height: 18px;
 background: var(--accent-color);
 border-radius: 50%;
 cursor: pointer;
 transition: background .2s;
 }
 input[type="range"]::-webkit-slider-thumb:hover {
 background: #66bb6a;
 }
 .value-display {
 font-family: 'Courier New', monospace;
 font-size: 0.9rem;
 color: var(--accent-color);
 margin-top: 5px;
 text-align: right;
 }
 #stats {
 position: absolute;
 top: 20px;
 right: 20px;
 background-color: rgba(45, 45, 45, 0.9);
 padding: 15px;
 border-radius: 8px;
 border: 1px solid #444;
 font-family: 'Courier New', monospace;
 pointer-events: none;
 }
 .stat-row {
 display: flex;
 justify-content: space-between;
 gap: 20px;
 margin-bottom: 5px;
 }
 .legend {
 display: flex;
 align-items: center;
 gap: 10px;
 font-size: 0.8rem;
 margin-top: 10px;
 }
 .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
 </style></head><body><header><h1>Geometric Optics: Keplerian Telescope</h1><p>Visualizing ray paths through an Objective and Eyepiece lens (Afocal configuration)</p></header><div id="main-container"><canvas id="opticsCanvas"></canvas><div id="stats"><div class="stat-row"><span>Magnification (M):</span><span id="mag-val">0.0x</span></div><div class="stat-row"><span>Telescope Length:</span><span id="len-val">0mm</span></div><div class="legend"><span class="dot" style="background:#ff4444"></span> On-Axis (Center)
 <span class="dot" style="background:#4488ff"></span> Off-Axis (Edge)
 </div></div><div id="controls"><div class="control-group"><label for="fObj">Objective Focal Length ($f_o$)</label><input type="range" id="fObj" min="200" max="600" value="400"><div class="value-display" id="fObj-val">400 mm</div></div><div class="control-group"><label for="fEye">Eyepiece Focal Length ($f_e$)</label><input type="range" id="fEye" min="30" max="150" value="80"><div class="value-display" id="fEye-val">80 mm</div></div><div class="control-group"><label for="angle">Incident Angle ($\alpha$)</label><input type="range" id="angle" min="0" max="5" step="0.1" value="2.5"><div class="value-display" id="angle-val">2.5°</div></div></div></div></body></html>
```

## website-html-245: Show how to build a 'sidebar' navigation.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 24.5, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Comprehensive Sidebar Tutorial</title><style>
 /* 
 * TEACHER'S NOTE: CSS VARIABLES
 * We define these at the root level. This makes maintaining the code easier.
 * If you want a wider sidebar, you change 260px to 300px here, and it updates everywhere.
 */
 :root {
 --sidebar-width: 260px;
 --sidebar-width-collapsed: 70px;
 --header-height: 60px;
 --primary-color: #4a90e2;
 --bg-color: #f4f4f4;
 --text-color: #333;
 --sidebar-bg: #2c3e50;
 --sidebar-text: #ecf0f1;
 --transition-speed: 0.3s;
 }
 /* Basic Reset to remove default browser margins */
 * {
 box-sizing: border-box;
 margin: 0;
 padding: 0;
 }
 body {
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 background-color: var(--bg-color);
 color: var(--text-color);
 }
 /* 
 * LAYOUT WRAPPER 
 * This uses Flexbox to put the Sidebar and Main Content next to each other.
 */
 .app-container {
 display: flex;
 min-height: 100vh; /* Full viewport height */
 overflow-x: hidden; /* Prevent horizontal scroll during animation */
 }
 /* 
 * SIDEBAR STYLING 
 * This is the nav element. It has a transition property to animate changes.
 */
 .sidebar {
 width: var(--sidebar-width);
 background-color: var(--sidebar-bg);
 color: var(--sidebar-text);
 display: flex;
 flex-direction: column;
 transition: width var(--transition-speed) ease; /* The magic animation */
 flex-shrink: 0; /* Prevent sidebar from shrinking when content is wide */
 white-space: nowrap; /* Prevent text wrapping when closing */
 overflow: hidden; /* Hide text when width is small */
 position: sticky;
 top: 0;
 height: 100vh;
 }
 /* Header inside the sidebar */
 .sidebar-header {
 height: var(--header-height);
 display: flex;
 align-items: center;
 padding: 0 20px;
 font-weight: bold;
 font-size: 1.2rem;
 border-bottom: 1px solid rgba(255,255,255,0.1);
 }
 .logo-text {
 opacity: 1;
 transition: opacity var(--transition-speed);
 }
 /* Navigation Links */
 .nav-links {
 list-style: none;
 padding-top: 20px;
 }
 .nav-links li {
 margin-bottom: 5px;
 }
 .nav-links a {
 display: flex;
 align-items: center;
 padding: 15px 20px;
 color: var(--sidebar-text);
 text-decoration: none;
 transition: background 0.2s;
 }
 .nav-links a:hover {
 background-color: rgba(255,255,255,0.1);
 border-left: 4px solid var(--primary-color);
 }
 .nav-links .icon {
 font-size: 1.2rem;
 min-width: 30px; /* Ensures icon stays aligned when text vanishes */
 margin-right: 10px;
 }
 .link-text {
 opacity: 1;
 transition: opacity var(--transition-speed);
 }
 /* 
 * MAIN CONTENT AREA 
 * flex-grow: 1 makes it take up all remaining space.
 */
 .main-content {
 flex-grow: 1;
 padding: 20px;
 transition: margin-left var(--transition-speed);
 }
 .top-bar {
 height: var(--header-height);
 background: white;
 display: flex;
 align-items: center;
 padding: 0 20px;
 box-shadow: 0 2px 5px rgba(0,0,0,0.05);
 margin-bottom: 20px;
 border-radius: 8px;
 }
/* ...rest of CSS omitted */</style></head><body><div class="app-container"><nav class="sidebar" id="sidebar"><div class="sidebar-header"><span class="icon">★</span><span class="logo-text">MyBrand</span></div><ul class="nav-links"><li><a href="#"><span class="icon">🏠</span><span class="link-text">Dashboard</span></a></li><li><a href="#"><span class="icon">📊</span><span class="link-text">Analytics</span></a></li><li><a href="#"><span class="icon">⚙️</span><span class="link-text">Settings</span></a></li><li><a href="#"><span class="icon">👤</span><span class="link-text">Profile</span></a></li></ul></nav><main class="main-content"><div class="overlay" id="overlay"></div><div class="top-bar"><button id="sidebarToggle" aria-label="Toggle Sidebar">☰</button><h2 style="margin-left: 15px;">Dashboard Overview</h2></div><div class="content"><p>Welcome to the comprehensive sidebar tutorial.</p><p>Click the "hamburger" icon (☰) above to toggle the sidebar.</p><p>On <strong>Desktop</strong>, it collapses to a "mini" icon view.</p><p>On <strong>Mobile</strong> (resize your browser), it slides out completely.</p><div style="margin-top: 20px; padding: 20px; background: white; border-radius: 8px;"><h3>Why this approach is robust:</h3><ul><li>Uses semantic HTML5 tags.</li><li>Uses pure CSS for animations (performant).</li><li>Uses Flexbox for layout stability.</li><li>Includes Mobile responsiveness.</li></ul></div></div></main></div></body></html>
```

## website-html-88: Explain how to use CSS `backdrop-filter` to create a dynamic frosted glass overlay that bl

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 23, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Advanced Backdrop Filter Tutorial</title><style>
 /* RESET & BASIC SETUP */
 * {
 box-sizing: border-box;
 margin: 0;
 padding: 0;
 }
 body {
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 line-height: 1.6;
 color: #333;
 /* I am adding a colorful background to make the blur obvious */
 background: linear-gradient(45deg, #ff9a9e 0%, #fad0c4 99%, #fad0c4 100%);
 min-height: 200vh; /* Ensuring enough height to scroll */
 }
 /* THE CONTAINER */
 .content-container {
 max-width: 800px;
 margin: 0 auto;
 padding: 20px;
 }
 /* 
 THE GLASS OVERLAY (The Star of the Show) 
 I am using position: sticky so it stays at the top of the viewport
 while the user scrolls.
 */
 .glass-overlay {
 position: sticky;
 top: 20px; /* Stands off the top slightly for visual flair */
 z-index: 100; /* Ensures it sits ON TOP of the scrolling content */
 /* Sizing and Spacing */
 width: 100%;
 padding: 20px 40px;
 margin-bottom: 40px;
 border-radius: 16px; /* Rounded corners look better with glass */
 /* === CRITICAL GLASSMORPHISM STYLES === */
 /* 1. The Blur Effect */
 /* Standard syntax */
 backdrop-filter: blur(12px) saturate(180%);
 /* Safari/Webkit fallback (Crucial for iOS support) */
 -webkit-backdrop-filter: blur(12px) saturate(180%);
 /* 2. The Translucency (Tint) */
 /* White background with 45% opacity */
 background-color: rgba(255, 255, 255, 0.45); 
 /* 3. The Edge (Highlight) */
 /* A subtle white border to mimic light catching the glass edge */
 border: 1px solid rgba(255, 255, 255, 0.3);
 /* 4. Shadow */
 /* A soft shadow adds depth, separating glass from background */
 box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1);
 }
 /* Styling the content inside the glass */
 .glass-nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-weight: 700;
 font-size: 1.5rem;
 color: #2c3e50;
 }
 .nav-links a {
 text-decoration: none;
 color: #2c3e50;
 margin-left: 20px;
 font-weight: 500;
 }
 /* Dummy Content Styles */
 h1 { margin-bottom: 20px; font-size: 3rem; }
 p { margin-bottom: 20px; font-size: 1.1rem; }
 .card {
 background: white;
 padding: 20px;
 border-radius: 12px;
 margin-bottom: 20px;
 box-shadow: 0 2px 10px rgba(0,0,0,0.05);
 }
 </style></head><body><div class="content-container"><header class="glass-overlay"><nav class="glass-nav"><div class="logo">GlassUI</div><div class="nav-links"><a href="#">Home</a><a href="#">About</a><a href="#">Contact</a></div></nav></header><main><h1>Dynamic Scrolling</h1><p>Scroll down to see the "Frosted Glass" effect in action. Notice how the colors and shapes below blur as they pass under the navigation bar.</p><div class="card"><h2>Content Block 1</h2><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p></div><p>The backdrop-filter CSS property applies one or more graphical effects to the area behind an element. Because it applies to everything behind the element, to see the effect you must make the element or its background at least partially transparent.</p><div class="card"><h2>Content Block 2</h2><p>Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.</p></div><div class="card"><h2>Content Block 3</h2><p>Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.</p></div><div class="card" style="height: 300px; background: #ff758c; color: white;"><h2>Colorful Element</h2><p>Watch how this vibrant color diffuses when it hits the glass overlay.</p></div><div class="card" style="height: 300px; background: #2c3e50; color: white;"><h2>Dark Element</h2><p>Dark colors create a contrasty blur.</p></div></main></div></body></html>
```

## website-html-168: Create a guide on building a 'speedometer' gauge using CSS conic gradients.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 23, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>CSS Conic Gradient Speedometer</title><style>
 /* 
 GLOBAL SETTINGS 
 Resetting margins and setting a font.
 */
 body {
 display: flex;
 flex-direction: column;
 justify-content: center;
 align-items: center;
 height: 100vh;
 background-color: #f0f4f8;
 font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
 margin: 0;
 }
 /* 
 GAUGE CONTAINER
 This is the "frame" of our speedometer.
 It is a semi-circle (width = 2x height).
 */
 .gauge-container {
 --gauge-width: 300px;
 --gauge-height: calc(var(--gauge-width) / 2);
 --bar-width: 40px;
 --color-safe: #2ecc71;
 --color-warn: #f1c40f;
 --color-danger: #e74c3c;
 position: relative;
 width: var(--gauge-width);
 height: var(--gauge-height);
 overflow: hidden; /* Important: Hides the bottom half of the circle */
 }
 /* 
 GAUGE BODY (The Arc)
 This uses the conic-gradient.
 */
 .gauge-body {
 width: 100%;
 height: 200%; /* Double height to make a full circle */
 border-radius: 50%;
 position: absolute;
 top: 0;
 left: 0;
 /* 
 CONIC GRADIENT EXPLANATION:
 'from 0.75turn' rotates the start to 9 o'clock.
 We paint from 0deg to 180deg (the top half).
 The rest is transparent.
 */
 background: conic-gradient(
 from 0.75turn, 
 var(--color-safe) 0deg 60deg, /* Safe zone (first 1/3) */
 var(--color-warn) 60deg 120deg, /* Warning zone (middle 1/3) */
 var(--color-danger) 120deg 180deg, /* Danger zone (last 1/3) */
 transparent 180deg /* Hide bottom half */
 );
 /* 
 MASKING
 This cuts out the center "donut hole".
 This is superior to using a white overlaid div because
 it works on any background image or color.
 */
 mask: radial-gradient(
 farthest-side, 
 transparent calc(100% - var(--bar-width)), 
 #000 calc(100% - var(--bar-width))
 );
 -webkit-mask: radial-gradient(
 farthest-side, 
 transparent calc(100% - var(--bar-width)), 
 #000 calc(100% - var(--bar-width))
 );
 }
 /* 
 THE NEEDLE
 Rotates based on the --value variable.
 */
 .gauge-needle {
 position: absolute;
 bottom: 0;
 left: 50%;
 width: 6px;
 height: calc(100% - 10px); /* Slightly shorter than radius */
 background: #333;
 border-radius: 5px 5px 0 0;
 /* PIVOT POINT: Bottom Center */
 transform-origin: bottom center;
 /* 
 CALCULATION:
 -90deg is the starting point (far left).
 We add (180deg * percentage / 100) to find the rotation.
 180 / 100 = 1.8. So we multiply value by 1.8.
 */
 transform: translateX(-50%) rotate(calc(-90deg + (var(--value) * 1.8deg)));
 /* Smooth movement */
 transition: transform 0.6s cubic-bezier(0.25, 1, 0.5, 1);
 z-index: 2;
 }
 /* The Cap at the bottom of the needle */
 .gauge-needle::after {
 content: '';
 position: absolute;
 bottom: -10px;
 left: 50%;
 transform: translateX(-50%);
 width: 20px;
 height: 20px;
 background: #333;
 border-radius: 50%;
 }
 /* Text Label */
 .gauge-label {
 position: absolute;
 bottom: 0;
 width: 100%;
 text-align: center;
 font-size: 24px;
 font-weight: bold;
 color: #444;
 z-index: 3;
 margin-bottom: 20px; /* Push it up a bit */
 }
 /* Controls for the demo */
 .controls {
 margin-top: 30px;
 display: flex;
 gap: 10px;
 }
 button {
 padding: 10px 20px;
 font-size: 16px;
 cursor: pointer;
 background: #fff;
 border: 1px solid #ccc;
 border-radius: 4px;
 transition: background 0.2s;
 }
 button:hover {
 background: #e0e0e0;
 }
</style></head><body><div class="gauge-container" id="speedometer" style="--value: 0;"><div class="gauge-body"></div><div class="gauge-needle"></div><div class="gauge-label" id="label">0 km/h</div></div><div class="controls"><button onclick="setSpeed(0)">Stop</button><button onclick="setSpeed(30)">Slow</button><button onclick="setSpeed(75)">Fast</button><button onclick="setSpeed(100)">Max</button><button onclick="randomSpeed()">Random</button></div></body></html>
```

## website-html-223-1: Generate a guide for implementing a 'vertical tab' interface with sliding content.

Source: Sweaterdog/website-html-2k (https://huggingface.co/datasets/Sweaterdog/website-html-2k), licence apache-2.0. Static craft score 23.5, rendered check score 44%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Vertical Sliding Tabs Guide</title><style>
 /* CSS VARIABLES FOR EASY CONFIGURATION */
 :root {
 --primary-color: #6366f1; /* Indigo */
 --bg-color: #f1f5f9;
 --text-color: #334155;
 --panel-height: 350px; /* Fixed height for the content window */
 --transition-curve: cubic-bezier(0.34, 1.56, 0.64, 1); /* Bouncy effect */
 --transition-duration: 0.6s;
 }
 body {
 font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
 background-color: #e2e8f0;
 display: flex;
 justify-content: center;
 align-items: center;
 min-height: 100vh;
 margin: 0;
 }
 /* CONTAINER */
 .vertical-tabs-container {
 display: flex;
 background: white;
 border-radius: 16px;
 box-shadow: 0 20px 50px rgba(0,0,0,0.1);
 overflow: hidden;
 width: 800px;
 max-width: 95%;
 }
 /* NAVIGATION COLUMN */
 .tab-nav {
 display: flex;
 flex-direction: column;
 width: 200px;
 background-color: var(--bg-color);
 padding: 30px 0;
 position: relative;
 }
 /* The sliding purple bar */
 .nav-indicator {
 position: absolute;
 left: 0;
 top: 0; /* Initial position */
 width: 4px;
 height: 0; /* Will be set by JS */
 background-color: var(--primary-color);
 transition: transform var(--transition-duration) var(--transition-curve);
 border-radius: 0 4px 4px 0;
 }
 .tab-button {
 background: transparent;
 border: none;
 text-align: left;
 padding: 18px 30px;
 cursor: pointer;
 font-size: 16px;
 color: #64748b;
 font-weight: 600;
 transition: color 0.3s ease;
 position: relative;
 z-index: 2;
 outline: none;
 }
 .tab-button:hover {
 color: var(--primary-color);
 background-color: rgba(99, 102, 241, 0.05);
 }
 .tab-button.active {
 color: var(--primary-color);
 }
 .tab-button:focus-visible {
 background-color: rgba(99, 102, 241, 0.1);
 box-shadow: inset 4px 0 0 var(--primary-color);
 }
 /* CONTENT AREA */
 .tab-viewport {
 flex: 1;
 height: var(--panel-height);
 overflow: hidden; /* Masks the long strip of content */
 position: relative;
 }
 .tab-content-wrapper {
 display: flex;
 flex-direction: column;
 width: 100%;
 /* The sliding magic happens here */
 transition: transform var(--transition-duration) var(--transition-curve);
 }
 .tab-panel {
 height: var(--panel-height); /* Matches viewport */
 padding: 50px;
 box-sizing: border-box;
 display: flex;
 flex-direction: column;
 justify-content: center;
 opacity: 0.5; /* Fade out inactive panels slightly */
 transition: opacity 0.4s ease;
 transform: scale(0.95); /* Slight zoom effect */
 transition: transform 0.5s ease;
 }
 /* When the panel is active (centered in view), we can style it via JS class or just rely on the viewport. 
 However, since we are moving the wrapper, all panels move. 
 We can add a specific class to the active panel in JS for extra effects. */
 .tab-panel.active-panel {
 opacity: 1;
 transform: scale(1);
 }
 .tab-panel h2 {
 margin: 0 0 15px 0;
 color: var(--text-color);
 font-size: 28px;
 }
/* ...rest of CSS omitted */</style></head><body><div class="vertical-tabs-container"><div class="tab-nav" role="tablist" aria-label="Content Sections"><div class="nav-indicator"></div><button class="tab-button" role="tab" aria-selected="true" aria-controls="panel-1" id="tab-1" tabindex="0">
 Overview
 </button><button class="tab-button" role="tab" aria-selected="false" aria-controls="panel-2" id="tab-2" tabindex="-1">
 Features
 </button><button class="tab-button" role="tab" aria-selected="false" aria-controls="panel-3" id="tab-3" tabindex="-1">
 Pricing
 </button><button class="tab-button" role="tab" aria-selected="false" aria-controls="panel-4" id="tab-4" tabindex="-1">
 Reviews
 </button></div><div class="tab-viewport"><div class="tab-content-wrapper"><section class="tab-panel" role="tabpanel" id="panel-1" aria-labelledby="tab-1"><h2>Project Overview</h2><p>Welcome to the vertical sliding interface. This pattern is excellent for storytelling or presenting distinct categories of information without overwhelming the user. Notice the smooth "elevator" effect as you switch tabs.</p></section><section class="tab-panel" role="tabpanel" id="panel-2" aria-labelledby="tab-2"><h2>Key Features</h2><p><ul><li>Smooth 60fps animations using GPU transforms.</li><li>Fully accessible with ARIA roles.</li><li>Keyboard navigation support.</li><li>Responsive design considerations.</li></ul></p></section><section class="tab-panel" role="tabpanel" id="panel-3" aria-labelledby="tab-3"><h2>Pricing Plans</h2><p>Designed for scalability. Whether you are a startup or an enterprise, our vertical tabs scale with your content. The sliding mechanism hides complexity behind a simple interaction.</p></section><section class="tab-panel" role="tabpanel" id="panel-4" aria-labelledby="tab-4"><h2>User Reviews</h2><p>"The animation is incredibly satisfying!" - User A<br><br>
 "I love how the content zooms in slightly as it arrives." - User B<br><br>
 This interaction creates a sense of depth and spatial awareness.</p></section></div></div></div></body></html>
```
