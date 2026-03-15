import React, { useState } from 'react';
import { Sparkles, Grid, Target, Home, Loader, Search, Infinity, Shield } from 'lucide-react';
import missionTemplates from '../../utils/missionTemplates';

export default function MissionTemplates({ roverData, onSelectTemplate }) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [customParams, setCustomParams] = useState({
    radius: 50,
    spacing: 15,
    width: 100,
    height: 100,
    points: 8
  });

  const templates = missionTemplates.getAll();
  const categories = ['all', 'security', 'survey', 'search', 'coverage', 'safety', 'training'];

  const getIcon = (iconString) => {
    const icons = {
      '🛡️': Shield,
      '📐': Grid,
      '🎯': Target,
      '🌀': Search,
      '🌾': Grid,
      '🏠': Home,
      '∞': Infinity
    };
    return icons[iconString] || Sparkles;
  };

  const handleTemplateClick = (template) => {
    let waypoints = [];

    try {
      switch (template.id) {
        case 'perimeter_patrol':
          waypoints = template.generator(roverData.lat, roverData.lng, customParams.radius, customParams.points);
          break;
        case 'grid_scan':
          waypoints = template.generator(roverData.lat, roverData.lng, customParams.width, customParams.spacing);
          break;
        case 'spiral_search':
          waypoints = template.generator(roverData.lat, roverData.lng, customParams.radius, customParams.spacing);
          break;
        case 'lawnmower':
          waypoints = template.generator(roverData.lat, roverData.lng, customParams.width, customParams.height, customParams.spacing);
          break;
        case 'figure_eight':
          waypoints = template.generator(roverData.lat, roverData.lng, customParams.radius, customParams.points);
          break;
        default:
          waypoints = template.generator(roverData.lat, roverData.lng);
      }

      if (onSelectTemplate) {
        onSelectTemplate(waypoints, template.name);
      }
    } catch (error) {
      console.error('Error generating template:', error);
      alert('Failed to generate mission template');
    }
  };

  const filteredTemplates = selectedCategory === 'all'
    ? templates
    : templates.filter(t => t.category === selectedCategory);

  return (
    <div className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-md rounded-xl border border-purple-500/30 p-4 shadow-2xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4 pb-3 border-b border-white/10">
        <Sparkles className="w-6 h-6 text-purple-400" />
        <h2 className="text-xl font-bold text-white uppercase tracking-wider">Mission Templates</h2>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2 mb-4">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1 rounded-full text-xs font-medium uppercase tracking-wider transition-all duration-200 ${selectedCategory === cat
                ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/50'
                : 'bg-white/10 text-white/70 hover:bg-white/20'
              }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-2 gap-3 mb-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
        {filteredTemplates.map(template => {
          const IconComponent = getIcon(template.icon);
          return (
            <button
              key={template.id}
              onClick={() => handleTemplateClick(template)}
              className="bg-gradient-to-br from-white/5 to-white/10 hover:from-purple-500/20 hover:to-pink-500/20 border border-white/10 hover:border-purple-500/50 rounded-lg p-4 transition-all duration-200 text-left group"
            >
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg flex items-center justify-center group-hover:scale-110 transition-transform duration-200">
                  <IconComponent className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white">{template.name}</div>
                  <div className="text-xs text-white/50 uppercase">{template.category}</div>
                </div>
              </div>
              <div className="text-xs text-white/70">{template.description}</div>
            </button>
          );
        })}
      </div>

      {/* Custom Parameters */}
      <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-4">
        <h3 className="text-sm font-bold text-white mb-3 uppercase">Custom Parameters</h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-white/70 block mb-1">Radius (m)</label>
            <input
              type="number"
              value={customParams.radius}
              onChange={(e) => setCustomParams({ ...customParams, radius: parseInt(e.target.value) })}
              className="w-full bg-white/10 border border-white/20 rounded px-3 py-2 text-white text-sm"
              min="10"
              max="200"
            />
          </div>
          <div>
            <label className="text-xs text-white/70 block mb-1">Spacing (m)</label>
            <input
              type="number"
              value={customParams.spacing}
              onChange={(e) => setCustomParams({ ...customParams, spacing: parseInt(e.target.value) })}
              className="w-full bg-white/10 border border-white/20 rounded px-3 py-2 text-white text-sm"
              min="5"
              max="50"
            />
          </div>
          <div>
            <label className="text-xs text-white/70 block mb-1">Width (m)</label>
            <input
              type="number"
              value={customParams.width}
              onChange={(e) => setCustomParams({ ...customParams, width: parseInt(e.target.value) })}
              className="w-full bg-white/10 border border-white/20 rounded px-3 py-2 text-white text-sm"
              min="20"
              max="200"
            />
          </div>
          <div>
            <label className="text-xs text-white/70 block mb-1">Height (m)</label>
            <input
              type="number"
              value={customParams.height}
              onChange={(e) => setCustomParams({ ...customParams, height: parseInt(e.target.value) })}
              className="w-full bg-white/10 border border-white/20 rounded px-3 py-2 text-white text-sm"
              min="20"
              max="200"
            />
          </div>
        </div>
      </div>

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(168, 85, 247, 0.3);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(168, 85, 247, 0.5);
        }
      `}</style>
    </div>
  );
}
