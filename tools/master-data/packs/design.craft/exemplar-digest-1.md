# Exemplar digest 1 of 2: polished pages (trimmed)

Licence: MIT (attribution: KalnRangelov/landing-page-training-data)

Source: Hugging Face datasets KalnRangelov/landing-page-training-data. Licences: KalnRangelov/landing-page-training-data = mit (attribution required). Selected 2026-11-27.
Extractive compilation: each page below is an original page, trimmed for length (CSS and markup cut, scripts and long SVG paths removed). Most are AI-generated and imperfect: study the visual treatments (hero, cards, gradients, shadows, spacing) and apply them in your own markup, never copy text or markup verbatim, and still follow every playbook rule (accessibility, tokens, self-contained).

---

## landing-page-79: Create a landing page for a dental practice called Nova Works. Use a dark theme with neon 

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 43.5, rendered check score 75%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Nova Works Dental</title><style>
 :root {
 --dark: #0a0e17;
 --darker: #050811;
 --neon: #00f3ff;
 --neon-glow: rgba(0, 243, 255, 0.5);
 --accent: #9d4edd;
 --light: #e0f7fa;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 font-family: -apple-system, system-ui, sans-serif;
 }
 body {
 background: linear-gradient(135deg, var(--darker) 0%, var(--dark) 100%);
 color: var(--light);
 min-height: 100vh;
 overflow-x: hidden;
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 20px;
 }
 header {
 padding: 25px 0;
 border-bottom: 1px solid rgba(0, 243, 255, 0.1);
 backdrop-filter: blur(10px);
 position: sticky;
 top: 0;
 z-index: 100;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-size: 1.8rem;
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon), var(--accent));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 text-shadow: 0 0 15px var(--neon-glow);
 }
 .nav-links {
 display: flex;
 gap: 30px;
 }
 .nav-links a {
 color: var(--light);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--neon);
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 60px;
 align-items: center;
 padding: 80px 0;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.1;
 margin-bottom: 20px;
 background: linear-gradient(90deg, #fff 30%, var(--neon));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 line-height: 1.6;
 margin-bottom: 30px;
 opacity: 0.9;
 }
 .btn {
 display: inline-block;
 background: linear-gradient(90deg, var(--neon), var(--accent));
 color: var(--dark);
 padding: 15px 35px;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 700;
 border: none;
 cursor: pointer;
 box-shadow: 0 0 25px var(--neon-glow);
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 0 35px var(--neon-glow);
 }
 .hero-image {
 background: linear-gradient(45deg, rgba(0, 243, 255, 0.1), rgba(157, 78, 221, 0.1));
 border-radius: 20px;
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 border: 1px solid rgba(0, 243, 255, 0.2);
 backdrop-filter: blur(10px);
 box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
 overflow: hidden;
 }
 .hero-image::before {
 content: "Radiant Smiles Start Here";
 font-size: 1.8rem;
 font-weight: 700;
 text-align: center;
 padding: 20px;
 color: var(--neon);
 text-shadow: 0 0 10px var(--neon-glow);
 }
 .features {
 padding: 80px 0;
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 margin-bottom: 50px;
 color: var(--neon);
 }
 .feature-grid {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
 gap: 30px;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">NOVA WORKS DENTAL</div><div class="nav-links"><a href="#">Home</a><a href="#">Services</a><a href="#">Team</a><a href="#">Contact</a></div></nav></div></header><main><section class="hero"><div class="container"><div class="hero-content"><div class="hero-text"><h1>Future-Focused Dental Care</h1><p>Experience the next generation of dental wellness. At Nova Works, we combine advanced technology with compassionate care to create radiant, healthy smiles that last a lifetime.</p><a href="#" class="btn">Book Your Consultation</a></div><div class="hero-image"></div></div></div></section><section class="features"><div class="container"><h2 class="section-title">Advanced Dental Solutions</h2><div class="feature-grid"><div class="card"><h3>Laser Dentistry</h3><p>Precision treatments with minimal discomfort and faster healing times using state-of-the-art laser technology.</p></div><div class="card"><h3>Digital Smile Design</h3><p>Visualize your perfect smile before treatment begins with our advanced 3D imaging and simulation software.</p></div><div class="card"><h3>Same-Day Crowns</h3><p>Receive custom ceramic crowns in a single visit with our in-house CAD/CAM milling technology.</p></div></div></div></section><section class="testimonials"><div class="container"><h2 class="section-title">Patient Experiences</h2><div class="testimonial-grid"><div class="testimonial"><p>"The most comfortable dental experience I've ever had. The laser treatment was painless and my recovery was incredibly fast."</p><div class="client">– Alex Morgan</div></div><div class="testimonial"><p>"Nova Works transformed my smile in just two visits. The digital preview showed exactly what to expect – amazing technology!"</p><div class="client">– Sam Rivera</div></div><div class="testimonial"><p>"From the futuristic office to the gentle care, this is dentistry reimagined. My whole family now comes here."</p><div class="client">– Jordan Chen</div></div></div></div></section></main><footer><div class="container"><p>© 2023 Nova Works Dental. All rights reserved. | 123 Innovation Drive, Tech City</p></div></footer>
<!-- ...rest omitted -->
```

## landing-page-64: Create a landing page for a rock climbing gym called Spark Works. Use a dark theme with ne

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 42, rendered check score 75%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Spark Works | Rock Climbing Gym</title><style>
 :root {
 --neon-green: #00ff9d;
 --neon-blue: #00d9ff;
 --dark-bg: #0a0a14;
 --dark-card: rgba(20, 20, 35, 0.7);
 --light-text: #f0f0f5;
 --border-glow: rgba(0, 255, 157, 0.3);
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 font-family: -apple-system, system-ui, sans-serif;
 }
 body {
 background: var(--dark-bg);
 color: var(--light-text);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container {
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
 font-size: 1.8rem;
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-blue));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 text-decoration: none;
 }
 .nav-links {
 display: flex;
 gap: 30px;
 }
 .nav-links a {
 color: var(--light-text);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--neon-green);
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 60px;
 align-items: center;
 padding: 80px 0;
 min-height: 80vh;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.2;
 margin-bottom: 20px;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-blue));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 margin-bottom: 30px;
 opacity: 0.9;
 }
 .btn {
 display: inline-block;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-blue));
 color: var(--dark-bg);
 padding: 15px 35px;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 700;
 border: none;
 cursor: pointer;
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 10px 25px rgba(0, 255, 157, 0.3);
 }
 .hero-image {
 background: linear-gradient(135deg, rgba(0, 255, 157, 0.1), rgba(0, 217, 255, 0.1));
 border-radius: 20px;
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 border: 1px solid var(--border-glow);
 backdrop-filter: blur(10px);
 box-shadow: 0 15px 35px rgba(0, 0, 0, 0.5);
 overflow: hidden;
 }
 .hero-image::before {
 content: '';
 position: absolute;
 width: 150%;
 height: 150%;
 background: conic-gradient(from 0deg, transparent, var(--neon-green), transparent);
 animation: rotate 10s linear infinite;
 }
 .hero-image div {
 background: var(--dark-card);
 padding: 20px;
 border-radius: 10px;
 z-index: 1;
 font-weight: 600;
 color: var(--neon-blue);
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 margin-bottom: 50px;
 color: var(--light-text);
 }
 .features {
 padding: 80px 0;
 }
 .feature-grid {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
 gap: 30px;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><a href="#" class="logo">Spark Works</a><div class="nav-links"><a href="#">Home</a><a href="#">Routes</a><a href="#">Membership</a><a href="#">Events</a><a href="#">Contact</a></div></nav></div></header><main><section class="hero"><div class="container" style="display: contents;"><div class="hero-text"><h1>Elevate Your Climb. Ignite Your Spark.</h1><p>Spark Works is where gravity meets creativity. Our state-of-the-art facility features dynamic bouldering zones, towering lead walls, and a vibrant community of climbers pushing their limits.</p><a href="#" class="btn">Start Your Journey</a></div><div class="hero-image"><div>Climbing Wall Visual</div></div></div></section><section class="features"><div class="container"><h2 class="section-title">Why Spark Works</h2><div class="feature-grid"><div class="feature-card"><h3>Dynamic Walls</h3><p>Over 15,000 sq ft of climbing surface with weekly route resets to keep challenges fresh and exciting.</p></div><div class="feature-card"><h3>Neon Night Climbs</h3><p>Experience climbing in a whole new light with our UV-lit evening sessions and glow-in-the-dark holds.</p></div><div class="feature-card"><h3>Community Hub</h3><p>Connect with fellow climbers in our lounge area, complete with gear shop, café, and yoga space.</p></div><div class="feature-card"><h3>Expert Coaching</h3><p>Personalized training programs from certified instructors to help you reach your next grade.</p></div></div></div></section><section class="testimonials"><div class="container"><h2 class="section-title">Climber Stories</h2><div class="testimonial-grid"><div class="testimonial-card"><p>"Spark Works transformed my approach to climbing. The routes are creative and the community is incredibly supportive. I've progressed two grades in just three months!"</p><div class="author">– Alex Morgan</div></div><div class="testimonial-card"><p>"The neon night climbs are absolutely magical. It's like climbing through a cyberpunk dream. Best gym atmosphere I've ever experienced."</p><div class="author">– Jamie Rivera</div></div><div class="testimonial-card"><p>"As a beginner, I w
<!-- ...rest omitted -->
```

## landing-page-166: Create a landing page for a spacecraft manufacturer called Nova Design. Use a dark theme w

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40.5, rendered check score 81%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Nova Design | The Future of Spacecraft</title><style>
 :root {
 --deep-space: #0a0e17;
 --star-dust: #1a1f2e;
 --neon-blue: #00f3ff;
 --neon-purple: #b967ff;
 --pure-white: #ffffff;
 --glass: rgba(255, 255, 255, 0.05);
 --glass-border: rgba(255, 255, 255, 0.1);
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 background: var(--deep-space);
 color: var(--pure-white);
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
 padding: 24px 0;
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
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon-blue), var(--neon-purple));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 letter-spacing: -0.5px;
 }
 .nav-links {
 display: flex;
 gap: 32px;
 }
 .nav-links a {
 color: var(--pure-white);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 position: relative;
 }
 .nav-links a:hover {
 color: var(--neon-blue);
 }
 .nav-links a::after {
 content: '';
 position: absolute;
 bottom: -5px;
 left: 0;
 width: 0;
 height: 2px;
 background: var(--neon-purple);
 transition: width 0.3s;
 }
 .nav-links a:hover::after {
 width: 100%;
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 60px;
 align-items: center;
 padding: 80px 0;
 min-height: 80vh;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.1;
 margin-bottom: 24px;
 background: linear-gradient(90deg, var(--pure-white), var(--neon-blue));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 color: #a0aec0;
 margin-bottom: 32px;
 max-width: 90%;
 }
 .btn {
 display: inline-block;
 padding: 14px 32px;
 background: linear-gradient(90deg, var(--neon-blue), var(--neon-purple));
 color: var(--deep-space);
 text-decoration: none;
 font-weight: 700;
 border-radius: 8px;
 transition: transform 0.3s, box-shadow 0.3s;
 border: none;
 cursor: pointer;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 10px 25px rgba(0, 243, 255, 0.3);
 }
 .hero-image {
 background: linear-gradient(135deg, var(--neon-blue), var(--neon-purple));
 height: 400px;
 border-radius: 20px;
 display: flex;
 align-items: center;
 justify-content: center;
 position: relative;
 overflow: hidden;
 }
 .hero-image::before {
 content: '';
 position: absolute;
 width: 200%;
 height: 200%;
 background: radial-gradient(circle, transparent 30%, var(--deep-space) 70%);
 animation: pulse 8s infinite linear;
 }
 @keyframes pulse {
 0% { transform: rotate(0deg); }
 100% { transform: rotate(360deg); }
 }
 .hero-image span {
 font-size: 1.5rem;
 font-weight: 700;
 z-index: 2;
 color: var(--deep-space);
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">NOVA DESIGN</div><div class="nav-links"><a href="#">Craft</a><a href="#">Technology</a><a href="#">Missions</a><a href="#">Company</a><a href="#">Contact</a></div></nav></div></header><main><section class="hero"><div class="container" style="display: contents;"><div class="hero-text"><h1>Engineering the Vessels for Interstellar Humanity</h1><p>Nova Design pioneers the next generation of spacecraft, blending cutting-edge physics with visionary design. We build the ships that will carry civilization beyond the horizon.</p><a href="#" class="btn">Explore the Fleet</a></div><div class="hero-image"><span>NOVA-CLASS PROTOTYPE</span></div></div></section><section class="features"><div class="container"><h2 class="section-title">Core Innovations</h2><div class="features-grid"><div class="feature-card"><div class="feature-icon">⚡</div><h3>Fusion Pulse Drive</h3><p>Our proprietary drive system enables sustained high-G travel with minimal fuel mass, reducing transit times within the solar system by 70%.</p></div><div class="feature-card"><div class="feature-icon">🛡️</div><h3>Adaptive Nanohull</h3><p>A self-repairing hull composite that hardens on impact and dissipates cosmic radiation, offering unparalleled crew safety.</p></div><div class="feature-card"><div class="feature-icon">🌐</div><h3>Gravity Web</h3><p>Artificial gravity fields generated without spin, providing Earth-like conditions throughout the vessel during long-duration missions.</p></div></div></div></section><section class="testimonials-section"><div class="container"><h2 class="section-title">Voices from the Void</h2><div class="testimonials"><div class="testimonial-card"><p class="testimonial-text">The responsiveness of the Nova Mark III during the Ceres rendezvous was nothing short of breathtaking. It handles like a dream.</p><p class="testimonial-author">– Commander Aris Thorne, Sol Transport Authority</p></div><div class="testimonial-card"><p class="testimonial-text">We entrusted Nova with our deep-space observatory platform. The precision engineering exceeded every specification.</p>
<!-- ...rest omitted -->
```

## landing-page-294: Create a landing page for a yoga studio called Orbit Solutions. Use a dark theme with neon

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 42, rendered check score 69%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Orbit Solutions | Yoga Studio</title><style>
 :root {
 --dark: #0a0a14;
 --darker: #05050a;
 --neon: #00f3ff;
 --neon-glow: 0 0 15px var(--neon);
 --neon-pink: #ff00d4;
 --glass: rgba(255, 255, 255, 0.05);
 --glass-border: rgba(255, 255, 255, 0.1);
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 background: var(--darker);
 color: #f0f0f0;
 line-height: 1.6;
 overflow-x: hidden;
 background-image: radial-gradient(circle at 20% 30%, rgba(0, 243, 255, 0.05) 0%, transparent 20%), radial-gradient(circle at 80% 70%, rgba(255, 0, 212, 0.05) 0%, transparent 20%);
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 2rem;
 }
 header {
 padding: 2rem 0;
 display: flex;
 justify-content: space-between;
 align-items: center;
 border-bottom: 1px solid var(--glass-border);
 }
 .logo {
 font-size: 1.8rem;
 font-weight: 700;
 background: linear-gradient(90deg, var(--neon), var(--neon-pink));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 text-shadow: var(--neon-glow);
 }
 nav ul {
 display: flex;
 list-style: none;
 gap: 2rem;
 }
 nav a {
 color: #ccc;
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 position: relative;
 }
 nav a:hover {
 color: var(--neon);
 }
 nav a::after {
 content: '';
 position: absolute;
 bottom: -5px;
 left: 0;
 width: 0;
 height: 2px;
 background: var(--neon);
 transition: width 0.3s;
 }
 nav a:hover::after {
 width: 100%;
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 4rem;
 align-items: center;
 padding: 5rem 0;
 min-height: 80vh;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.2;
 margin-bottom: 1.5rem;
 background: linear-gradient(90deg, #fff, var(--neon));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 color: #aaa;
 margin-bottom: 2rem;
 max-width: 90%;
 }
 .btn {
 display: inline-block;
 background: transparent;
 color: var(--neon);
 border: 2px solid var(--neon);
 padding: 0.9rem 2rem;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 600;
 letter-spacing: 1px;
 transition: all 0.3s;
 box-shadow: var(--neon-glow);
 }
 .btn:hover {
 background: var(--neon);
 color: var(--dark);
 box-shadow: 0 0 25px var(--neon);
 }
 .hero-image {
 background: var(--glass);
 border-radius: 20px;
 border: 1px solid var(--glass-border);
 backdrop-filter: blur(10px);
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 overflow: hidden;
 box-shadow: 0 15px 35px rgba(0, 0, 0, 0.5);
 position: relative;
 }
 .hero-image::before {
 content: '';
 position: absolute;
 width: 150%;
 height: 150%;
 background: conic-gradient(from 0deg, transparent, var(--neon), transparent 30%);
 animation: rotate 10s linear infinite;
 }
/* ...rest of CSS omitted */</style></head><body><div class="container"><header><div class="logo">Orbit Solutions</div><nav><ul><li><a href="#">Home</a></li><li><a href="#">Classes</a></li><li><a href="#">Teachers</a></li><li><a href="#">Schedule</a></li><li><a href="#">Contact</a></li></ul></nav></header><main><section class="hero"><div class="hero-text"><h1>Find Your Center in the Cosmic Flow</h1><p>Orbit Solutions blends ancient yoga wisdom with modern movement science. Journey inward under our neon-lit dome and discover a practice that aligns body, mind, and space.</p><a href="#" class="btn">Launch Your Practice</a></div><div class="hero-image"><div>Image: Meditative pose under cosmic light</div></div></section><section><h2 class="section-title">Our Orbital Features</h2><div class="features"><div class="card"><h3>Zero-Gravity Yoga</h3><p>Experience weightless flow with our anti-gravity silk systems, designed to decompress the spine and deepen stretches.</p></div><div class="card"><h3>Neon Lunar Flow</h3><p>Vinyasa sessions illuminated by responsive LED lighting that syncs with breath and movement rhythms.</p></div><div class="card"><h3>Cosmic Sound Baths</h3><p>Immerse in vibrational healing with crystal singing bowls and spatial audio in our dedicated resonance chamber.</p></div><div class="card"><h3>Orbit Community</h3><p>Connect with fellow practitioners in our digital cosmos hub for shared journeys and virtual gatherings.</p></div></div></section><section><h2 class="section-title">Celestial Testimonials</h2><div class="testimonials"><div class="testimonial"><p>"Orbit transformed my practice. The neon-lit sessions feel like flowing through a galaxy. My stress has literally dissolved into stardust."</p><div class="author"><img src="#" alt="Alex Morgan"><div><h4>Alex Morgan</h4><span>6 months in orbit</span></div></div></div><div class="testimonial"><p>"The zero-gravity class unlocked flexibility I never knew I had. It's not just yoga; it's an experience that recalibrates your entire being."</p><div class="author"><img src="#" alt="Sam Rivera"><div><h4>Sam Rivera</h4><span>Cosmic Flow Instructor</span></div></div></div><div class="testimonial"><p>"As a
<!-- ...rest omitted -->
```

## landing-page-49: Create a landing page for a martial arts dojo called Lux Works. Use an editorial/magazine 

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 41.5, rendered check score 69%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Lux Works | The Art of Disciplined Movement</title><style>
 :root {
 --primary: #1a1a1a;
 --secondary: #c9a96e;
 --light: #f8f5f0;
 --dark: #0a0a0a;
 --accent: #8b4513;
 --spacing-xs: 0.5rem;
 --spacing-sm: 1rem;
 --spacing-md: 2rem;
 --spacing-lg: 4rem;
 --spacing-xl: 6rem;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
 line-height: 1.6;
 color: var(--primary);
 background-color: var(--light);
 overflow-x: hidden;
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 var(--spacing-md);
 }
 header {
 padding: var(--spacing-md) 0;
 position: relative;
 z-index: 10;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 1.8rem;
 font-weight: bold;
 color: var(--primary);
 letter-spacing: 1px;
 }
 .nav-links {
 display: flex;
 gap: var(--spacing-lg);
 }
 .nav-links a {
 text-decoration: none;
 color: var(--primary);
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--secondary);
 }
 .hero {
 position: relative;
 height: 85vh;
 margin-bottom: var(--spacing-xl);
 display: flex;
 align-items: center;
 }
 .hero-bg {
 position: absolute;
 top: 0;
 left: 0;
 width: 100%;
 height: 100%;
 background: linear-gradient(135deg, var(--dark) 0%, #2a2a2a 100%);
 clip-path: polygon(0 0, 100% 0, 100% 85%, 0 100%);
 z-index: 1;
 }
 .hero-content {
 position: relative;
 z-index: 2;
 color: var(--light);
 max-width: 600px;
 margin-left: 10%;
 }
 .hero-title {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 4.5rem;
 line-height: 1.1;
 margin-bottom: var(--spacing-md);
 letter-spacing: -0.5px;
 }
 .hero-subtitle {
 font-size: 1.2rem;
 opacity: 0.9;
 margin-bottom: var(--spacing-lg);
 max-width: 500px;
 }
 .hero-cards {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
 gap: var(--spacing-md);
 position: absolute;
 bottom: -80px;
 left: 50%;
 transform: translateX(-50%);
 width: 90%;
 z-index: 3;
 }
 .card {
 background: var(--light);
 padding: var(--spacing-lg);
 border-radius: 4px;
 box-shadow: 0 15px 35px rgba(0,0,0,0.1);
 transition: transform 0.3s;
 }
 .card:hover {
 transform: translateY(-10px);
 }
 .card h3 {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 1.5rem;
 margin-bottom: var(--spacing-sm);
 color: var(--dark);
 }
 section {
 padding: var(--spacing-xl) 0;
 }
 .section-title {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 3rem;
 text-align: center;
 margin-bottom: var(--spacing-lg);
 color: var(--dark);
 }
 .comparison {
 background: #fff;
 padding: var(--spacing-lg);
 border-radius: 4px;
 box-shadow: 0 10px 30px rgba(0,0,0,0.05);
 overflow-x: auto;
 }
 table {
 width: 100%;
 border-collapse: collapse;
 min-width: 600px;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">LUX WORKS</div><div class="nav-links"><a href="#philosophy">Philosophy</a><a href="#programs">Programs</a><a href="#comparison">Comparison</a><a href="#contact">Contact</a></div></nav></div></header><main><section class="hero"><div class="hero-bg"></div><div class="container"><div class="hero-content"><h1 class="hero-title">The Art of Disciplined Movement</h1><p class="hero-subtitle">Lux Works is a contemporary dojo where traditional martial arts meet modern movement science. We cultivate strength, precision, and mental clarity through disciplined practice.</p></div></div><div class="container hero-cards"><div class="card"><h3>Internal Arts</h3><p>Tai Chi, Bagua, and Xingyi for fluidity, balance, and internal energy cultivation.</p></div><div class="card"><h3>Striking Arts</h3><p>Karate, Taekwondo, and Muay Thai for power, speed, and technical precision.</p></div><div class="card"><h3>Movement Labs</h3><p>Proprioception, mobility, and functional strength for all skill levels.</p></div></div></section><section id="comparison" class="container"><h2 class="section-title">Path Comparison</h2><div class="comparison"><table><thead><tr><th>Discipline</th><th>Focus</th><th>Intensity</th><th>Best For</th></tr></thead><tbody><tr><td class="highlight">Tai Chi</td><td>Flow & Meditation</td><td>Low</td><td>Stress relief, balance</td></tr><tr><td class="highlight">Karate</td><td>Form & Power</td><td>Medium-High</td><td>Discipline, self-defense</td></tr><tr><td class="highlight">Movement Lab</td><td>Mobility & Control</td><td>Variable</td><td>All athletes, rehab</td></tr><tr><td class="highlight">Muay Thai</td><td>Striking & Conditioning</td><td>High</td><td>Fitness, competition</td></tr></tbody></table></div></section><section id="contact" class="container"><h2 class="section-title">Begin Your Practice</h2><form class="contact-form"><div class="form-group"><label for="name">Full Name</label><input type="text" id="name" required></div><div class="form-group"><label for="email">Email Address</label><input type="email" id="email" required></div>
<!-- ...rest omitted -->
```

## landing-page-37: Create a landing page for a rock climbing gym called Orbit HQ. Use a dark theme with neon 

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40, rendered check score 75%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Orbit HQ | Rock Climbing Gym</title><style>
 :root {
 --neon-green: #00ff9d;
 --neon-purple: #9d4edd;
 --dark-bg: #0a0a14;
 --dark-card: rgba(20, 20, 30, 0.7);
 --text-light: #f0f0f0;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 background: var(--dark-bg);
 color: var(--text-light);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 20px;
 }
 header {
 padding: 20px 0;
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
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-purple));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .nav-links {
 display: flex;
 gap: 30px;
 }
 .nav-links a {
 color: var(--text-light);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--neon-green);
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 50px;
 align-items: center;
 padding: 80px 0;
 min-height: 80vh;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.1;
 margin-bottom: 20px;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-purple));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 margin-bottom: 30px;
 opacity: 0.9;
 }
 .btn {
 display: inline-block;
 background: linear-gradient(90deg, var(--neon-green), var(--neon-purple));
 color: var(--dark-bg);
 padding: 14px 32px;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 700;
 border: none;
 cursor: pointer;
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 10px 20px rgba(157, 78, 221, 0.3);
 }
 .hero-image {
 background: linear-gradient(135deg, rgba(0, 255, 157, 0.1), rgba(157, 78, 221, 0.1));
 border-radius: 20px;
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 backdrop-filter: blur(10px);
 border: 1px solid rgba(255, 255, 255, 0.1);
 box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
 }
 .hero-image::before {
 content: "VERTICAL TERRAIN";
 font-size: 2rem;
 font-weight: 800;
 color: var(--neon-green);
 text-shadow: 0 0 10px rgba(0, 255, 157, 0.5);
 }
 .features {
 padding: 80px 0;
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 margin-bottom: 50px;
 color: var(--neon-purple);
 }
 .feature-grid {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
 gap: 30px;
 }
 .feature-card {
 background: var(--dark-card);
 backdrop-filter: blur(10px);
 border-radius: 15px;
 padding: 30px;
 border: 1px solid rgba(255, 255, 255, 0.1);
 transition: transform 0.3s, border-color 0.3s;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">ORBIT HQ</div><div class="nav-links"><a href="#features">Features</a><a href="#testimonials">Testimonials</a><a href="#membership">Membership</a><a href="#contact">Contact</a></div></nav></div></header><main><section class="hero"><div class="container"><div class="hero-content"><div class="hero-text"><h1>Defy Gravity. Find Your Orbit.</h1><p>Orbit HQ is where climbers of all levels find their path. With state-of-the-art walls, expert coaching, and a vibrant community, your next ascent starts here.</p><a href="#membership" class="btn">Launch Your Climb</a></div><div class="hero-image"></div></div></div></section><section id="features" class="features"><div class="container"><h2 class="section-title">Gym Features</h2><div class="feature-grid"><div class="feature-card"><h3>Boulder Zone</h3><p>Over 5,000 sq ft of dedicated bouldering terrain with weekly reset routes for all skill levels.</p></div><div class="feature-card"><h3>Auto-Belays</h3><p>Climb solo with our extensive auto-belay systems on top-rope and lead walls up to 55 feet.</p></div><div class="feature-card"><h3>Moonboard</h3><p>Train with our competition-standard Moonboard setup to track progress and challenge yourself.</p></div><div class="feature-card"><h3>Community Hub</h3><p>Relax in our lounge, enjoy healthy snacks, and connect with fellow climbers after your session.</p></div></div></div></section><section id="testimonials" class="testimonials"><div class="container"><h2 class="section-title">Climber Stories</h2><div class="testimonial-grid"><div class="testimonial-card"><p>"Orbit HQ transformed my climbing. The community and routes pushed me from V3 to V6 in just three months!"</p><div class="author">– Alex R.</div></div><div class="testimonial-card"><p>"As a beginner, I felt welcomed immediately. The staff and classes gave me the confidence to lead climb."</p><div class="author">– Sam K.</div></div><div class="testimonial-card"><p>"The best gym in the city. The setting is creative, the walls are clean, and the vibe is unbeatable."</p><div class="author">– Jordan T.</div></div></div></div>
<!-- ...rest omitted -->
```

## landing-page-74: Create a landing page for a hot air balloon rides called Orbit. Use a dark theme with neon

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40, rendered check score 75%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Orbit | Hot Air Balloon Rides</title><style>
 :root {
 --neon-cyan: #00f3ff;
 --neon-magenta: #ff00ff;
 --dark-bg: #0a0a14;
 --dark-card: rgba(20, 20, 35, 0.7);
 --text-light: #f0f0ff;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 font-family: -apple-system, system-ui, sans-serif;
 }
 body {
 background-color: var(--dark-bg);
 color: var(--text-light);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 20px;
 }
 header {
 padding: 25px 0;
 border-bottom: 1px solid rgba(255, 255, 255, 0.05);
 backdrop-filter: blur(10px);
 position: sticky;
 top: 0;
 z-index: 100;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-size: 28px;
 font-weight: 800;
 background: linear-gradient(90deg, var(--neon-cyan), var(--neon-magenta));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 text-shadow: 0 0 10px rgba(0, 243, 255, 0.3);
 }
 .nav-links {
 display: flex;
 gap: 30px;
 }
 .nav-links a {
 color: var(--text-light);
 text-decoration: none;
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--neon-cyan);
 }
 .hero {
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 50px;
 align-items: center;
 padding: 80px 0;
 min-height: 85vh;
 }
 .hero-text h1 {
 font-size: 3.5rem;
 line-height: 1.2;
 margin-bottom: 20px;
 background: linear-gradient(90deg, #fff, var(--neon-cyan));
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 }
 .hero-text p {
 font-size: 1.2rem;
 margin-bottom: 30px;
 opacity: 0.9;
 }
 .btn {
 display: inline-block;
 padding: 15px 35px;
 background: linear-gradient(90deg, var(--neon-cyan), var(--neon-magenta));
 color: var(--dark-bg);
 text-decoration: none;
 font-weight: 700;
 border-radius: 50px;
 border: none;
 cursor: pointer;
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 10px 25px rgba(0, 243, 255, 0.3);
 }
 .hero-image {
 background: linear-gradient(135deg, rgba(0, 243, 255, 0.1), rgba(255, 0, 255, 0.1));
 border-radius: 20px;
 height: 400px;
 display: flex;
 align-items: center;
 justify-content: center;
 backdrop-filter: blur(20px);
 border: 1px solid rgba(255, 255, 255, 0.1);
 box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
 position: relative;
 overflow: hidden;
 }
 .hero-image::before {
 content: '';
 position: absolute;
 width: 200px;
 height: 200px;
 background: radial-gradient(circle, var(--neon-cyan), transparent 70%);
 opacity: 0.2;
 top: -50px;
 right: -50px;
 }
 .hero-image::after {
 content: '🎈';
 font-size: 120px;
 filter: drop-shadow(0 0 15px rgba(255, 0, 255, 0.5));
 }
 .section-title {
 text-align: center;
 font-size: 2.5rem;
 margin-bottom: 50px;
 color: var(--neon-cyan);
 }
 .features {
 padding: 80px 0;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">Orbit</div><div class="nav-links"><a href="#">Flights</a><a href="#">Locations</a><a href="#">About</a><a href="#">Contact</a></div></nav></div></header><main><section class="hero"><div class="container" style="display: contents;"><div class="hero-text"><h1>Touch The Sky With Orbit Balloon Rides</h1><p>Experience breathtaking views and serene moments high above the clouds. Our luxury hot air balloon rides offer unforgettable adventures for everyone.</p><a href="#" class="btn">Book Your Flight</a></div><div class="hero-image"></div></div></section><section class="features"><div class="container"><h2 class="section-title">Why Choose Orbit</h2><div class="feature-grid"><div class="feature-card"><h3>Sunrise & Sunset Flights</h3><p>Experience the magic of golden hour from the sky. Our timed flights capture nature's most stunning displays.</p></div><div class="feature-card"><h3>Expert Pilots</h3><p>All our pilots are certified professionals with thousands of hours of flight experience and local knowledge.</p></div><div class="feature-card"><h3>Luxury Experience</h3><p>From champagne toasts to premium seating, we provide a first-class adventure from takeoff to landing.</p></div></div></div></section><section class="testimonials"><div class="container"><h2 class="section-title">Sky-High Reviews</h2><div class="testimonial-grid"><div class="testimonial-card"><p>"An absolutely magical experience. The views were unreal and the entire team made us feel so safe and special."</p><div class="author"><div class="author-avatar"></div><div><strong>Alex Morgan</strong><div>Adventure Enthusiast</div></div></div></div><div class="testimonial-card"><p>"I proposed during our sunset flight and she said yes! Thank you Orbit for the perfect setting for our special moment."</p><div class="author"><div class="author-avatar"></div><div><strong>Jamie & Taylor</strong><div>Newly Engaged</div></div></div></div><div class="testimonial-card"><p>"As someone afraid of heights, I was nervous. But the gentle ascent and serene flight completely changed my perspective!"</p><div class="author">
<!-- ...rest omitted -->
```

## landing-page-36: Create a landing page for a space tourism company called Fern Co. Use a nature-inspired de

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 40, rendered check score 69%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Fern Co. | Earth to Orbit</title><style>
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 background: #0a1f0a;
 color: #e8f5e8;
 display: flex;
 min-height: 100vh;
 overflow-x: hidden;
 }
 .sidebar {
 width: 280px;
 background: rgba(18, 42, 18, 0.95);
 padding: 2.5rem 2rem;
 border-right: 1px solid #2a5c2a;
 position: fixed;
 height: 100vh;
 display: flex;
 flex-direction: column;
 z-index: 100;
 }
 .logo {
 font-size: 2.2rem;
 font-weight: 800;
 background: linear-gradient(135deg, #8bc34a, #4caf50);
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 margin-bottom: 3rem;
 letter-spacing: -0.5px;
 }
 .nav-links {
 list-style: none;
 display: flex;
 flex-direction: column;
 gap: 1.2rem;
 flex-grow: 1;
 }
 .nav-links a {
 color: #c8e6c9;
 text-decoration: none;
 font-size: 1.1rem;
 padding: 0.8rem 1.2rem;
 border-radius: 12px;
 transition: all 0.3s ease;
 display: flex;
 align-items: center;
 gap: 12px;
 }
 .nav-links a:hover, .nav-links a.active {
 background: rgba(76, 175, 80, 0.15);
 color: #a5d6a7;
 transform: translateX(8px);
 }
 .nav-links a::before {
 content: '🌿';
 font-size: 1.2rem;
 }
 .main-content {
 margin-left: 280px;
 flex: 1;
 padding: 3rem 4rem;
 max-width: 1200px;
 }
 .hero {
 margin-bottom: 4rem;
 }
 .hero h1 {
 font-size: 4rem;
 line-height: 1.1;
 background: linear-gradient(to right, #c5e1a5, #81c784);
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 margin-bottom: 1.5rem;
 max-width: 800px;
 }
 .hero p {
 font-size: 1.3rem;
 color: #b2dfdb;
 max-width: 600px;
 line-height: 1.6;
 margin-bottom: 2.5rem;
 }
 .cta-button {
 display: inline-block;
 background: linear-gradient(135deg, #388e3c, #66bb6a);
 color: white;
 padding: 1.2rem 2.8rem;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 600;
 font-size: 1.2rem;
 box-shadow: 0 10px 25px rgba(56, 142, 60, 0.4);
 transition: all 0.3s ease;
 border: none;
 cursor: pointer;
 }
 .cta-button:hover {
 transform: translateY(-5px);
 box-shadow: 0 15px 30px rgba(56, 142, 60, 0.6);
 }
 .stats {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
 gap: 2rem;
 margin: 4rem 0;
 }
 .stat-card {
 background: rgba(255, 255, 255, 0.05);
 padding: 2rem;
 border-radius: 20px;
 border: 1px solid rgba(76, 175, 80, 0.2);
 text-align: center;
 backdrop-filter: blur(10px);
 transition: transform 0.3s ease;
 }
 .stat-card:hover {
 transform: translateY(-10px);
 }
 .stat-number {
 font-size: 3.5rem;
 font-weight: 800;
 background: linear-gradient(135deg, #aed581, #4caf50);
 -webkit-background-clip: text;
 background-clip: text;
 color: transparent;
 line-height: 1;
 }
 .stat-label {
 font-size: 1.1rem;
 color: #c8e6c9;
 margin-top: 0.5rem;
 }
/* ...rest of CSS omitted */</style></head><body><nav class="sidebar"><div class="logo">Fern Co.</div><ul class="nav-links"><li><a href="#" class="active">Voyages</a></li><li><a href="#">Eco-Orbits</a></li><li><a href="#">Biodomes</a></li><li><a href="#">Mission Log</a></li><li><a href="#">Green Crew</a></li><li><a href="#">Contact Earth</a></li></ul></nav><main class="main-content"><section class="hero"><h1>Where Earth's Roots Meet the Stars</h1><p>Fern Co. pioneers sustainable space tourism, blending celestial wonder with deep ecological stewardship. Journey beyond the atmosphere while keeping our green planet at heart.</p><a href="#" class="cta-button">Cultivate Your Cosmic Journey</a></section><div class="stats"><div class="stat-card"><div class="stat-number" data-count="127">0</div><div class="stat-label">Orbital Forests Planted</div></div><div class="stat-card"><div class="stat-number" data-count="42">0</div><div class="stat-label">Zero-Emission Launches</div></div><div class="stat-card"><div class="stat-number" data-count="2319">0</div><div class="stat-label">Voyagers Inspired</div></div><div class="stat-card"><div class="stat-number" data-count="98">0</div><div class="stat-label">Earth-Like Habitats</div></div></div><section class="content-section"><h2>The Organic Approach to Orbit</h2><p>Our vessels are grown from advanced mycelium composites and powered by photosynthetic energy systems. Each journey includes participation in our orbital reforestation initiative, leaving a living legacy among the stars. Experience weightlessness amidst floating gardens and return with a renewed connection to our biosphere.</p></section><section class="banner"><h3>Next Departure: The Canopy Module</h3><p>Join our pioneering mission to deploy the first fully self-sustaining orbital ecosystem. Limited seats available for this historic voyage combining luxury, science, and planetary care.</p><a href="#" class="cta-button">Secure Your Biopod</a></section></main></body></html>
```

## landing-page-66: Create a landing page for a tattoo studio called Sage. Use a nature-inspired design with e

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 41.5, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Sage | Nature-Inspired Tattoo Studio</title><style>
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 :root {
 --sage: #8a9a5b;
 --moss: #556b2f;
 --clay: #a0522d;
 --sand: #f5deb3;
 --stone: #e8e4d9;
 --shadow: rgba(85, 107, 47, 0.15);
 }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 display: flex;
 min-height: 100vh;
 background: var(--stone);
 color: #333;
 overflow-x: hidden;
 }
 .sidebar {
 width: 280px;
 background: linear-gradient(180deg, var(--sage) 0%, var(--moss) 100%);
 color: white;
 padding: 3rem 2rem;
 position: fixed;
 height: 100vh;
 display: flex;
 flex-direction: column;
 justify-content: space-between;
 box-shadow: 10px 0 30px var(--shadow);
 z-index: 100;
 }
 .logo {
 font-size: 2.8rem;
 font-weight: 700;
 margin-bottom: 3rem;
 letter-spacing: 2px;
 position: relative;
 display: inline-block;
 }
 .logo::after {
 content: '';
 position: absolute;
 bottom: -10px;
 left: 0;
 width: 60px;
 height: 3px;
 background: var(--sand);
 border-radius: 2px;
 }
 .nav-links {
 list-style: none;
 margin-top: 2rem;
 }
 .nav-links li {
 margin-bottom: 1.5rem;
 }
 .nav-links a {
 color: white;
 text-decoration: none;
 font-size: 1.2rem;
 font-weight: 500;
 padding: 0.5rem 0;
 display: block;
 border-bottom: 2px solid transparent;
 transition: all 0.3s ease;
 }
 .nav-links a:hover {
 border-bottom-color: var(--sand);
 padding-left: 10px;
 }
 .sidebar-footer {
 font-size: 0.9rem;
 opacity: 0.8;
 }
 .content {
 flex: 1;
 margin-left: 280px;
 padding: 4rem;
 max-width: 1200px;
 }
 .hero {
 margin-bottom: 5rem;
 }
 .hero h1 {
 font-size: 4rem;
 color: var(--moss);
 line-height: 1.1;
 margin-bottom: 1.5rem;
 max-width: 800px;
 }
 .hero p {
 font-size: 1.3rem;
 color: var(--clay);
 max-width: 600px;
 line-height: 1.6;
 }
 .stats {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
 gap: 2rem;
 margin: 4rem 0;
 }
 .stat-card {
 background: white;
 padding: 2rem;
 border-radius: 20px;
 box-shadow: 0 10px 30px var(--shadow);
 text-align: center;
 transition: transform 0.3s ease;
 border: 1px solid var(--sand);
 }
 .stat-card:hover {
 transform: translateY(-10px);
 }
 .stat-number {
 font-size: 3.5rem;
 font-weight: 700;
 color: var(--moss);
 display: block;
 line-height: 1;
 }
 .stat-label {
 color: var(--clay);
 font-size: 1.1rem;
 margin-top: 0.5rem;
 }
 .cta-banner {
 background: linear-gradient(135deg, var(--sage), var(--moss));
 color: white;
 padding: 4rem;
 border-radius: 30px;
 margin-top: 5rem;
 text-align: center;
 box-shadow: 0 20px 40px var(--shadow);
 position: relative;
 overflow: hidden;
 }
 .cta-banner::before {
 content: '';
 position: absolute;
 top: -50%;
 right: -50%;
 width: 200px;
 height: 200px;
 background: var(--sand);
 opacity: 0.1;
 border-radius: 50%;
 }
 .cta-banner h2 {
 font-size: 2.8rem;
 margin-bottom: 1.5rem;
 }
/* ...rest of CSS omitted */</style></head><body><aside class="sidebar"><div><div class="logo">SAGE</div><ul class="nav-links"><li><a href="#home">Roots</a></li><li><a href="#artists">Artists</a></li><li><a href="#gallery">Gallery</a></li><li><a href="#process">Process</a></li><li><a href="#contact">Contact</a></li></ul></div><div class="sidebar-footer"><p>Ink inspired by earth.<br>Art that grows with you.</p></div></aside><main class="content"><section class="hero"><h1>Where skin becomes canvas, nature becomes art.</h1><p>At Sage, we blend organic forms, earthy pigments, and mindful craftsmanship to create tattoos that feel like they've always been a part of you.</p></section><section class="stats"><div class="stat-card"><span class="stat-number" data-count="12">0</span><span class="stat-label">Years Rooted</span></div><div class="stat-card"><span class="stat-number" data-count="5000">0</span><span class="stat-label">Stories Inked</span></div><div class="stat-card"><span class="stat-number" data-count="8">0</span><span class="stat-label">Master Artists</span></div><div class="stat-card"><span class="stat-number" data-count="100">0</span><span class="stat-label">Natural Elements</span></div></section><section class="cta-banner"><h2>Begin your organic journey.</h2><p>Book a consultation with one of our artists. Together, we'll design a piece that resonates with your story and the natural world.</p><a href="#book" class="cta-button">Cultivate Your Design</a></section></main></body></html>
```

## landing-page-258: Create a landing page for a haunted house attraction called Pulse Group. Use a bright, min

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 41.5, rendered check score 56%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Pulse Group | Haunted House</title><style>
 * { margin: 0; padding: 0; box-sizing: border-box; }
 :root { --accent: #ff3366; --light: #f9f9f9; --dark: #111111; }
 body {
 font-family: -apple-system, system-ui, sans-serif;
 background-color: var(--light);
 color: var(--dark);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container { max-width: 1200px; margin: 0 auto; padding: 0 20px; }
 header { padding: 30px 0; position: relative; z-index: 10; }
 nav { display: flex; justify-content: space-between; align-items: center; }
 .logo { font-size: 1.8rem; font-weight: 800; letter-spacing: -0.5px; color: var(--accent); }
 .nav-links { display: flex; gap: 30px; }
 .nav-links a { text-decoration: none; color: inherit; font-weight: 500; transition: color 0.3s; }
 .nav-links a:hover { color: var(--accent); }
 .hero {
 height: 85vh;
 display: flex;
 align-items: center;
 justify-content: center;
 text-align: center;
 position: relative;
 overflow: hidden;
 margin-bottom: 80px;
 }
 .hero-bg {
 position: absolute;
 top: 0; left: 0; width: 100%; height: 100%;
 background: linear-gradient(45deg, #ff3366, #ff9933, #33ffcc, #3366ff);
 background-size: 400% 400%;
 animation: gradientPulse 15s ease infinite;
 opacity: 0.05;
 z-index: 1;
 }
 @keyframes gradientPulse {
 0% { background-position: 0% 50%; }
 50% { background-position: 100% 50%; }
 100% { background-position: 0% 50%; }
 }
 .hero-content { position: relative; z-index: 2; max-width: 800px; padding: 40px; }
 .hero h1 { font-size: 4rem; font-weight: 800; margin-bottom: 20px; line-height: 1.1; }
 .hero p { font-size: 1.2rem; margin-bottom: 30px; color: #555; }
 .btn {
 display: inline-block;
 background-color: var(--accent);
 color: white;
 padding: 15px 35px;
 border-radius: 50px;
 text-decoration: none;
 font-weight: 600;
 letter-spacing: 0.5px;
 transition: transform 0.3s, box-shadow 0.3s;
 border: none;
 cursor: pointer;
 }
 .btn:hover { transform: translateY(-3px); box-shadow: 0 10px 20px rgba(255, 51, 102, 0.2); }
 section { margin-bottom: 100px; }
 h2 { font-size: 2.5rem; text-align: center; margin-bottom: 50px; font-weight: 700; }
 .portfolio-grid {
 display: grid;
 grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
 grid-auto-rows: 200px;
 grid-gap: 20px;
 grid-auto-flow: dense;
 }
 .portfolio-item {
 background-color: white;
 border-radius: 12px;
 overflow: hidden;
 box-shadow: 0 5px 15px rgba(0,0,0,0.05);
 transition: transform 0.3s, box-shadow 0.3s;
 display: flex;
 align-items: center;
 justify-content: center;
 font-weight: 700;
 font-size: 1.5rem;
 color: var(--accent);
 position: relative;
 }
 .portfolio-item:hover { transform: translateY(-10px); box-shadow: 0 15px 30px rgba(0,0,0,0.1); }
 .portfolio-item:nth-child(3n) { grid-column: span 2; }
 .portfolio-item:nth-child(5n) { grid-row: span 2; }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">PULSE GROUP</div><div class="nav-links"><a href="#experience">Experience</a><a href="#portfolio">Portfolio</a><a href="#tickets">Tickets</a><a href="#contact">Contact</a></div></nav></div></header><main><section class="hero"><div class="hero-bg"></div><div class="hero-content"><h1>Fear Reimagined</h1><p>Pulse Group delivers a minimalist nightmare—a haunted house experience where psychological tension meets stark, bright design. Step into the void.</p><a href="#tickets" class="btn">Secure Your Ticket</a></div></section><section id="portfolio" class="container"><h2>Chambers of Dread</h2><div class="portfolio-grid"><div class="portfolio-item">The White Silence</div><div class="portfolio-item">Echo Hall</div><div class="portfolio-item">Neon Labyrinth</div><div class="portfolio-item">Static Garden</div><div class="portfolio-item">Pulse Chamber</div><div class="portfolio-item">Infinite Corridor</div><div class="portfolio-item">Mirror Void</div><div class="portfolio-item">Data Ghost</div></div></section><section id="tickets" class="container" style="text-align: center;"><h2>Embrace the Pulse</h2><p style="max-width: 600px; margin: 0 auto 40px; color: #555; font-size: 1.1rem;">Limited sessions available. Our experience is designed for small groups to maximize intensity. Book now before the season ends.</p><a href="#" class="btn">View Session Times & Pricing</a></section></main><footer><div class="container"><div class="footer-logo">PULSE GROUP</div><p class="footer-text">A minimalist haunted attraction located in the heart of the city. Not recommended for those under 16.</p><div class="social-links"><a href="#">Instagram</a><a href="#">Twitter</a><a href="#">TikTok</a></div><p class="copyright">&copy; 2023 Pulse Group Haunted House. All rights reserved.</p></div></footer></body></html>
```

## landing-page-277: Create a landing page for a puzzle company called Zenith Design. Use an editorial/magazine

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 41.5, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Zenith Design | Editorial Puzzles</title><style>
 :root {
 --ink: #1a1a1a;
 --paper: #f9f7f3;
 --accent: #8b4513;
 --highlight: #d4a574;
 --light: #e8e2d6;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, sans-serif;
 background-color: var(--paper);
 color: var(--ink);
 line-height: 1.6;
 overflow-x: hidden;
 }
 .container {
 max-width: 1200px;
 margin: 0 auto;
 padding: 0 2rem;
 }
 header {
 padding: 2rem 0;
 border-bottom: 1px solid var(--light);
 position: relative;
 z-index: 10;
 background-color: var(--paper);
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 2.2rem;
 font-weight: bold;
 letter-spacing: -0.5px;
 color: var(--accent);
 }
 .nav-links a {
 margin-left: 2rem;
 text-decoration: none;
 color: var(--ink);
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--accent);
 }
 .hero {
 margin-top: -4rem;
 padding: 8rem 0 6rem;
 position: relative;
 }
 .hero-content {
 max-width: 700px;
 position: relative;
 z-index: 2;
 }
 .hero h1 {
 font-family: Georgia, 'Times New Roman', serif;
 font-size: 4.5rem;
 line-height: 1.1;
 margin-bottom: 1.5rem;
 color: var(--ink);
 letter-spacing: -1px;
 }
 .hero p {
 font-size: 1.3rem;
 color: #555;
 margin-bottom: 3rem;
 max-width: 600px;
 }
 .hero-cards {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
 gap: 2rem;
 margin-top: 4rem;
 position: relative;
 z-index: 1;
 }
 .card {
 background: white;
 padding: 2rem;
 border-radius: 4px;
 box-shadow: 0 10px 30px rgba(0,0,0,0.08);
 border-top: 4px solid var(--highlight);
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .card:hover {
 transform: translateY(-5px);
 box-shadow: 0 15px 40px rgba(0,0,0,0.12);
 }
 .card h3 {
 font-family: Georgia, serif;
 font-size: 1.8rem;
 margin-bottom: 1rem;
 color: var(--accent);
 }
 .comparison {
 padding: 5rem 0;
 background: linear-gradient(to bottom, var(--paper), white);
 }
 .section-title {
 font-family: Georgia, serif;
 font-size: 3rem;
 text-align: center;
 margin-bottom: 3rem;
 color: var(--ink);
 }
 table {
 width: 100%;
 border-collapse: collapse;
 margin: 0 auto;
 max-width: 900px;
 box-shadow: 0 5px 15px rgba(0,0,0,0.05);
 background: white;
 }
 th, td {
 padding: 1.5rem;
 text-align: left;
 border-bottom: 1px solid var(--light);
 }
 th {
 font-family: Georgia, serif;
 font-size: 1.2rem;
 background-color: var(--light);
 color: var(--accent);
 }
 tr:last-child td {
 border-bottom: none;
 }
 .check {
 color: #2e8b57;
 font-weight: bold;
 }
 .contact {
 padding: 5rem 0;
 background-color: white;
 }
 .contact-form {
 max-width: 600px;
 margin: 0 auto;
 display: grid;
 gap: 1.5rem;
 }
 .form-group {
 display: flex;
 flex-direction: column;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><div class="logo">Zenith Design</div><div class="nav-links"><a href="#">Collections</a><a href="#">Editorial</a><a href="#">Process</a><a href="#">Journal</a></div></nav></div></header><section class="hero"><div class="container"><div class="hero-content"><h1>The Art of the Puzzle, Elevated.</h1><p>Zenith Design crafts limited-edition puzzles that blend challenging gameplay with museum-quality art and editorial depth. Each piece is a story.</p><button>View the Latest Collection</button></div><div class="hero-cards"><div class="card"><h3>Archival Prints</h3><p>Our images are sourced from rare archives and contemporary artists, printed on premium, fade-resistant stock.</p></div><div class="card"><h3>Editorial Themes</h3><p>Each puzzle is accompanied by a booklet with essays, interviews, and context from leading writers.</p></div><div class="card"><h3>Precision Cut</h3><p>Laser-cut wooden pieces with unique, thematic shapes that connect the physical experience to the narrative.</p></div></div></div></section><section class="comparison"><div class="container"><h2 class="section-title">The Zenith Difference</h2><table><thead><tr><th>Feature</th><th>Standard Puzzles</th><th>Zenith Design</th></tr></thead><tbody><tr><td>Material</td><td>Cardboard</td><td class="check">Birch Plywood</td></tr><tr><td>Art Curation</td><td>Licensed Stock</td><td class="check">Commissioned & Archival</td></tr><tr><td>Accompanying Text</td><td>None</td><td class="check">Editorial Booklet</td></tr><tr><td>Piece Variability</td><td>Standard Cut</td><td class="check">Thematic Silhouettes</td></tr><tr><td>Edition Size</td><td>Mass Production</td><td class="check">Limited & Numbered</td></tr></tbody></table></div></section><section class="contact"><div class="container"><h2 class="section-title">Request the Editorial</h2><p style="text-align: center; margin-bottom: 3rem; max-width: 600px; margin-left: auto; margin-right: auto;">Join our mailing list to receive previews of upcoming puzzles, essays from our contributors, and exclusive access to limited releases.</p><form class="contact-form">
<!-- ...rest omitted -->
```

## landing-page-217: Create a landing page for a podcast hosting platform called Bloom Dynamics. Use an editori

Source: KalnRangelov/landing-page-training-data (https://huggingface.co/datasets/KalnRangelov/landing-page-training-data), licence mit. Static craft score 41.5, rendered check score 50%.

```html
<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Bloom Dynamics | Podcast Hosting</title><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"><style>
 :root {
 --primary: #2a2d43;
 --secondary: #8a6d8b;
 --accent: #d4a574;
 --light: #f8f5f2;
 --dark: #1a1c2b;
 --serif: 'Georgia', 'Times New Roman', serif;
 --sans: -apple-system, system-ui, sans-serif;
 }
 * {
 margin: 0;
 padding: 0;
 box-sizing: border-box;
 }
 body {
 font-family: var(--sans);
 color: var(--primary);
 background-color: var(--light);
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
 padding: 2rem 0;
 position: relative;
 z-index: 10;
 }
 nav {
 display: flex;
 justify-content: space-between;
 align-items: center;
 }
 .logo {
 font-family: var(--serif);
 font-size: 2rem;
 font-weight: bold;
 color: var(--primary);
 text-decoration: none;
 }
 .nav-links a {
 margin-left: 2rem;
 text-decoration: none;
 color: var(--primary);
 font-weight: 500;
 transition: color 0.3s;
 }
 .nav-links a:hover {
 color: var(--secondary);
 }
 .hero {
 min-height: 85vh;
 position: relative;
 margin-top: -4rem;
 padding-top: 8rem;
 display: grid;
 grid-template-columns: 1fr 1fr;
 gap: 3rem;
 align-items: center;
 }
 .hero-content h1 {
 font-family: var(--serif);
 font-size: 4rem;
 line-height: 1.1;
 margin-bottom: 1.5rem;
 color: var(--dark);
 }
 .hero-content p {
 font-size: 1.2rem;
 margin-bottom: 2rem;
 color: #555;
 max-width: 90%;
 }
 .btn {
 display: inline-block;
 background: linear-gradient(135deg, var(--secondary), var(--primary));
 color: white;
 padding: 1rem 2rem;
 border-radius: 2px;
 text-decoration: none;
 font-weight: 600;
 letter-spacing: 0.5px;
 transition: transform 0.3s, box-shadow 0.3s;
 }
 .btn:hover {
 transform: translateY(-3px);
 box-shadow: 0 10px 20px rgba(138, 109, 139, 0.2);
 }
 .hero-cards {
 display: grid;
 grid-template-columns: repeat(2, 1fr);
 gap: 1.5rem;
 position: relative;
 }
 .card {
 background: white;
 padding: 2rem;
 border-radius: 4px;
 box-shadow: 0 10px 30px rgba(0,0,0,0.08);
 transition: transform 0.3s;
 }
 .card:hover {
 transform: translateY(-10px);
 }
 .card:nth-child(1) {
 transform: translateY(30px);
 }
 .card:nth-child(3) {
 transform: translateY(30px);
 }
 .card i {
 font-size: 2rem;
 color: var(--accent);
 margin-bottom: 1rem;
 }
 .card h3 {
 font-family: var(--serif);
 margin-bottom: 0.5rem;
 font-size: 1.4rem;
 }
 section {
 padding: 5rem 0;
 }
 .section-title {
 font-family: var(--serif);
 font-size: 2.8rem;
 text-align: center;
 margin-bottom: 3rem;
 color: var(--dark);
 }
 .comparison {
 background: white;
 border-radius: 4px;
 overflow: hidden;
 box-shadow: 0 5px 25px rgba(0,0,0,0.05);
 }
 table {
 width: 100%;
 border-collapse: collapse;
 }
 thead {
 background: var(--primary);
 color: white;
 }
 th, td {
 padding: 1.5rem;
 text-align: left;
 border-bottom: 1px solid #eee;
 }
 th {
 font-family: var(--serif);
 font-size: 1.2rem;
 }
/* ...rest of CSS omitted */</style></head><body><header><div class="container"><nav><a href="#" class="logo">Bloom Dynamics</a><div class="nav-links"><a href="#">Features</a><a href="#">Pricing</a><a href="#">Resources</a><a href="#">Login</a></div></nav></div></header><main><section class="hero"><div class="container"><div class="hero-content"><h1>Where Your Voice Finds Its Audience</h1><p>Bloom Dynamics delivers professional podcast hosting with magazine‑grade analytics, seamless distribution, and tools designed for storytellers who mean business.</p><a href="#" class="btn">Start Your 14‑Day Trial</a></div><div class="hero-cards"><div class="card"><i class="fas fa-chart-line"></i><h3>Deep Analytics</h3><p>Understand listener engagement with demographic and geographic insights.</p></div><div class="card"><i class="fas fa-satellite-dish"></i><h3>One‑Click Distribution</h3><p>Publish to Spotify, Apple, Google, and more with a single upload.</p></div><div class="card"><i class="fas fa-users"></i><h3>Collaborative Tools</h3><p>Invite co‑hosts, editors, and producers to your private workspace.</p></div><div class="card"><i class="fas fa-shield-alt"></i><h3>Unlimited Storage</h3><p>Host every episode you create. No caps, no hidden fees.</p></div></div></div></section><section><div class="container"><h2 class="section-title">Why Choose Bloom Dynamics?</h2><div class="comparison"><table><thead><tr><th>Feature</th><th>Bloom Dynamics</th><th>Basic Hosts</th></tr></thead><tbody><tr><td>Advanced Audience Insights</td><td class="check">Included</td><td class="cross">Limited</td></tr><tr><td>Unlimited Episodes & Storage</td><td class="check">Yes</td><td class="cross">No</td></tr><tr><td>Customizable Player</td><td class="check">Fully Branded</td><td class="cross">Generic</td></tr><tr><td>Monetization Tools</td><td class="check">Built‑in</td><td class="cross">Third‑Party</td></tr><tr><td>Priority Support</td><td class="check">24/7</td><td class="cross">Email Only</td></tr></tbody></table></div></div></section><section><div class="container">
<!-- ...rest omitted -->
```
