import React, { useRef, useEffect } from 'react';

export default function WeatherMapShader({ type = 'wind', intensity = 0.5 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    window.addEventListener('resize', resize);
    resize();

    // Particle System
    const particles = [];
    const particleCount = Math.floor(200 * intensity);

    class Particle {
      constructor() {
        this.reset();
      }
      reset() {
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.vx = (Math.random() * 2 + 1) * (type === 'wind' ? 2 : 0.5);
        this.vy = (Math.random() * 0.5 - 0.25) * (type === 'wind' ? 1 : 5); // Fall down for rain
        this.life = Math.random() * 100;
        this.opacity = Math.random() * 0.5;
        this.size = type === 'wind' ? Math.random() * 2 + 1 : 1;
      }
      update() {
        this.x += this.vx;
        this.y += this.vy;
        this.life -= 0.5;
        if (this.x > canvas.width || this.y > canvas.height || this.life < 0) {
          this.reset();
          if (type === 'wind') this.x = -10;
          if (type === 'rain') this.y = -10;
        }
      }
      draw() {
        ctx.beginPath();
        if (type === 'wind') {
          ctx.moveTo(this.x, this.y);
          ctx.lineTo(this.x - 20, this.y);
          ctx.strokeStyle = `rgba(0, 240, 255, ${this.opacity * (this.life / 100)})`;
          ctx.lineWidth = this.size;
          ctx.stroke();
        } else if (type === 'rain') {
          ctx.moveTo(this.x, this.y);
          ctx.lineTo(this.x, this.y + 10);
          ctx.strokeStyle = `rgba(180, 200, 255, ${this.opacity})`;
          ctx.stroke();
        }
      }
    }

    for (let i = 0; i < particleCount; i++) {
      particles.push(new Particle());
    }

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(p => {
        p.update();
        p.draw();
      });
      animationFrameId = requestAnimationFrame(render);
    };
    render();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [type, intensity]);

  return (
    <canvas 
      ref={canvasRef} 
      className="absolute inset-0 pointer-events-none z-[1000] mix-blend-screen opacity-40"
      style={{ filter: 'blur(1px)' }}
    />
  );
}
