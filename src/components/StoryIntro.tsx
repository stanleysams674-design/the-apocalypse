import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { gameAudio } from '../game/audio';

interface StoryIntroProps {
  characterName: string;
  onFinish: () => void;
}

const SLIDES = [
  {
    chapter: 'Day 0 — The Outbreak',
    headline: 'Civilization fell in seventy-two hours.',
    body: 'It started inside a sealed wing beneath Helios Research Lab. By nightfall, emergency broadcasts cut to static, ambulances sat empty in the intersections, and the infected flooded every district.',
  },
  {
    chapter: 'The Eleven Survivors',
    headline: 'Swisha refused to leave anyone behind.',
    body: 'With his younger sister Samantha, Victor, Vincent, Maryjane, Shiesty, Patrice, Prany X, MK, Lewis, and Cee, eleven friends banded together on the edge of the residential block.',
  },
  {
    chapter: 'Mission 01 — The First Night',
    headline: 'Survive the streets. Fortify Outpost Haven. Find the cure.',
    body: 'Rumors say St. Mercy Central Hospital still holds an experimental antidote inside its research wing. Stay together, watch the dark, and do not let the infection spread.',
  },
];

export const StoryIntro: React.FC<StoryIntroProps> = ({ characterName, onFinish }) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    gameAudio.unlock();
    gameAudio.playCinematicTransition();
    gameAudio.startGameplayMusic('story_mission');
    return () => {
      gameAudio.stopGameplayMusic();
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (index < SLIDES.length - 1) {
        gameAudio.playCinematicTransition();
        setIndex((i) => i + 1);
      } else {
        onFinish();
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [index, onFinish]);

  const slide = SLIDES[index];

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-6 lg:p-10 bg-[#080a0d]/92 overflow-y-auto">
      <div className="flex items-center justify-between shrink-0">
        <span className="font-display text-lg sm:text-xl font-bold tracking-widest text-amber-500 uppercase">
          THE APOCALYPSE
        </span>
        <button
          onClick={onFinish}
          className="px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#151b22] border border-white/10 rounded-md cursor-pointer"
        >
          Skip Intro
        </button>
      </div>

      <div className="max-w-2xl mx-auto text-center space-y-2 sm:space-y-4 my-auto py-2">
        <p className="text-[10px] sm:text-xs tracking-[0.25em] uppercase text-amber-500 font-semibold">
          {slide.chapter}
        </p>
        <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight text-balance">
          {slide.headline}
        </h2>
        <p className="text-xs sm:text-sm lg:text-base text-slate-300 leading-relaxed max-w-xl mx-auto">{slide.body}</p>
        <p className="text-[11px] sm:text-xs text-slate-500 pt-1">
          Deploying as <span className="text-slate-200 font-medium">{characterName}</span>
        </p>
      </div>

      <div className="flex items-center justify-between max-w-2xl w-full mx-auto shrink-0 pt-2">
        <div className="flex gap-2">
          {SLIDES.map((s, i) => (
            <div
              key={s.chapter}
              className={`h-1 w-12 rounded-full transition-colors ${
                i <= index ? 'bg-amber-500' : 'bg-slate-700'
              }`}
            />
          ))}
        </div>

        <button
          onClick={() => {
            if (index < SLIDES.length - 1) {
              gameAudio.playCinematicTransition();
              setIndex(index + 1);
            } else {
              onFinish();
            }
          }}
          className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-[#0B0E11] font-bold text-sm rounded-md cursor-pointer"
        >
          <span>{index < SLIDES.length - 1 ? 'Next' : 'Enter the City'}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
