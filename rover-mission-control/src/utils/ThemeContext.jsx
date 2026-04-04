import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
};

const themes = {
  cyberpunk: {
    name: 'Cyberpunk',
    colors: {
      primary: '#00f0ff',
      secondary: '#a855f7',
      accent: '#ff00ff',
      success: '#00ff88',
      warning: '#ffaa00',
      danger: '#ff0055',
      bg: '#050510',
      bgSecondary: '#0a0a1a',
      text: '#ffffff'
    },
    effects: {
      glow: true,
      scanlines: true,
      chromatic: false
    }
  },
  nasa: {
    name: 'NASA Blue',
    colors: {
      primary: '#0b3d91',
      secondary: '#fc3d21',
      accent: '#ffffff',
      success: '#7fba00',
      warning: '#ffb900',
      danger: '#e81123',
      bg: '#000814',
      bgSecondary: '#001d3d',
      text: '#ffffff'
    },
    effects: {
      glow: false,
      scanlines: false,
      chromatic: false
    }
  },
  matrix: {
    name: 'Matrix',
    colors: {
      primary: '#00ff00',
      secondary: '#003b00',
      accent: '#00ff00',
      success: '#00ff00',
      warning: '#ffff00',
      danger: '#ff0000',
      bg: '#000000',
      bgSecondary: '#001100',
      text: '#00ff00'
    },
    effects: {
      glow: true,
      scanlines: true,
      chromatic: true
    }
  },
  military: {
    name: 'Military',
    colors: {
      primary: '#4a5c42',
      secondary: '#8b9862',
      accent: '#c9d96b',
      success: '#6b8e23',
      warning: '#daa520',
      danger: '#b22222',
      bg: '#1a1f16',
      bgSecondary: '#2d3428',
      text: '#e0e0e0'
    },
    effects: {
      glow: false,
      scanlines: true,
      chromatic: false
    }
  }
};

export function ThemeProvider({ children }) {
  const [currentTheme, setCurrentTheme] = useState('cyberpunk');

  useEffect(() => {
    const saved = localStorage.getItem('rover_theme');
    if (saved && themes[saved]) {
      setCurrentTheme(saved);
    }
  }, []);

  const switchTheme = (themeName) => {
    if (themes[themeName]) {
      setCurrentTheme(themeName);
      localStorage.setItem('rover_theme', themeName);
    }
  };

  const theme = themes[currentTheme];

  // Apply CSS custom properties
  useEffect(() => {
    const root = document.documentElement;
    Object.entries(theme.colors).forEach(([key, value]) => {
      root.style.setProperty(`--color-${key}`, value);
    });
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, currentTheme, switchTheme, themes }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Theme Switcher Component
export function ThemeSwitcher() {
  const { currentTheme, switchTheme, themes: allThemes } = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="bg-white/10 hover:bg-white/20 border border-white/20 text-white px-4 py-2 rounded-lg transition-all duration-200 flex items-center gap-2"
      >
        <div className="w-4 h-4 rounded-full bg-gradient-to-r from-cyan-400 to-purple-500"></div>
        <span className="text-sm font-medium">{allThemes[currentTheme].name}</span>
      </button>

      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          {/* Dropdown */}
          <div className="absolute right-0 mt-2 w-64 bg-slate-900/95 backdrop-blur-md border border-white/20 rounded-lg shadow-2xl z-50 overflow-hidden">
            <div className="p-2">
              <div className="text-xs text-white/50 uppercase tracking-wider px-3 py-2">
                Select Theme
              </div>
              <div className="space-y-1">
                {Object.entries(allThemes).map(([key, theme]) => (
                  <button
                    key={key}
                    onClick={() => {
                      switchTheme(key);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded transition-all duration-200 flex items-center justify-between ${
                      currentTheme === key
                        ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 border border-cyan-500/50'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span className="text-white font-medium">{theme.name}</span>
                    <div
                      className="w-6 h-6 rounded border border-white/20"
                      style={{
                        background: `linear-gradient(135deg, ${theme.colors.primary}, ${theme.colors.secondary})`
                      }}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
