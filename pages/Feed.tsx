
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { DaySection } from '../components/DaySection';
import { addDays, getTodayISO, getDiffInDays, formatDateDisplay, isFutureDate } from '../utils/dateHelpers';
import { Search, Plus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNotes } from '../store/NotesContext';

const INITIAL_PAST_DAYS = 14;

export const Feed: React.FC = () => {
  const { days: noteContent, feedState, setFeedState } = useNotes();
  const { days, expandedDays } = feedState;

  const [showReturnButton, setShowReturnButton] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  
  // Refs for Scroll Compensation (Button Click)
  const prevScrollHeightRef = useRef(0);
  const isPrependingRef = useRef(false);

  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { scrollToIntoDate?: string; scrollToLineIndex?: number; fromSearch?: boolean; searchQuery?: string } | null;

  // 1. Initialization: Load dates if empty, otherwise use cached
  useEffect(() => {
    if (days.length > 0) {
        setIsInitialized(true);
        return;
    }

    const today = getTodayISO();
    const dateList: string[] = [];
    
    // Start with Today
    dateList.push(today);
    
    // Add Past
    for (let i = 1; i <= INITIAL_PAST_DAYS; i++) {
      dateList.push(addDays(today, -i));
    }
    
    setFeedState(prev => ({ ...prev, days: dateList }));
    setIsInitialized(true);
  }, []);

  // 2. Scroll Restoration & Compensation
  useLayoutEffect(() => {
      if ('scrollRestoration' in window.history) {
          window.history.scrollRestoration = 'manual';
      }

      // Handle Prepending Scroll Adjustment (Future Dates)
      if (isPrependingRef.current) {
          const currentScrollHeight = document.documentElement.scrollHeight;
          const diff = currentScrollHeight - prevScrollHeightRef.current;
          
          // Adjust scroll position downwards to maintain visual anchor
          if (diff > 0) {
              window.scrollTo(0, window.scrollY + diff);
          }
          isPrependingRef.current = false;
          return;
      }

      if (!isInitialized) return;

      // Prioritize Navigation Target (from search/todo list)
      if (navState?.scrollToIntoDate) {
            const timer = setTimeout(() => {
                const el = document.getElementById(`day-${navState.scrollToIntoDate}`);
                if (el) {
                    el.scrollIntoView({ block: 'start' });
                }
            }, 100); 
            return () => clearTimeout(timer);
      } 
      
      // Otherwise Restore Saved Position
      else if (feedState.scrollPosition > 0) {
          window.scrollTo(0, feedState.scrollPosition);
      }
  }, [isInitialized, navState, days]); // Re-run on days change to handle prepending adjustment

  // 3. Save Scroll Position on Unmount
  useEffect(() => {
      const saveScroll = () => {
          setFeedState(prev => ({ ...prev, scrollPosition: window.scrollY }));
      };
      return () => saveScroll();
  }, []);


  // Infinite Scroll Observers (Bottom only now)
  useEffect(() => {
    if (!isInitialized) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          if (entry.target === bottomSentinelRef.current) {
            loadMorePast();
          }
        }
      });
    }, { rootMargin: '200px' });

    if (bottomSentinelRef.current) observer.observe(bottomSentinelRef.current);

    return () => observer.disconnect();
  }, [days, isInitialized]);

  const loadMoreFuture = () => {
    // Capture height BEFORE update to calculate diff later
    prevScrollHeightRef.current = document.documentElement.scrollHeight;
    isPrependingRef.current = true;

    setFeedState((prev) => {
      const firstDate = prev.days[0]; 
      const newDates = [];
      for (let i = 1; i <= 14; i++) {
        newDates.unshift(addDays(firstDate, i)); 
      }
      return { ...prev, days: [...newDates, ...prev.days] };
    });
  };

  const loadMorePast = () => {
    setFeedState((prev) => {
      const lastDate = prev.days[prev.days.length - 1]; 
      const newDates = [];
      for (let i = 1; i <= 7; i++) {
        newDates.push(addDays(lastDate, -i)); 
      }
      return { ...prev, days: [...prev.days, ...newDates] };
    });
  };

  const handleExpandDay = (date: string) => {
      setFeedState(prev => {
          const newSet = new Set(prev.expandedDays);
          newSet.add(date);
          return { ...prev, expandedDays: newSet };
      });
  };

  // Return to Today Button Logic
  useEffect(() => {
    const handleScroll = () => {
        if (navState?.fromSearch) return; 

        const todayEl = document.getElementById(`day-${getTodayISO()}`);
        if (!todayEl) return;
        
        const rect = todayEl.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        
        if (rect.bottom < 0 || rect.top > viewportHeight) {
            setShowReturnButton(true);
        } else {
            setShowReturnButton(false);
        }
    };

    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [navState]);

  const scrollToToday = () => {
    const todayEl = document.getElementById(`day-${getTodayISO()}`);
    if (todayEl) {
      todayEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  
  const backToSearch = () => {
      if (navState?.searchQuery) {
          navigate(`/search?q=${encodeURIComponent(navState.searchQuery)}`);
      } else {
          navigate('/search');
      }
  };

  const today = getTodayISO();

  if (!isInitialized) return null; 

  return (
    <div className="pb-20 relative">
      {/* Relative Header Buttons (Scroll with content) - Negative margin to pull into header space */}
      <div className="relative -mt-16 mb-6 px-4 flex justify-center gap-3 z-40 pointer-events-none">
          <button 
            onClick={loadMoreFuture}
            className="h-10 px-6 flex items-center justify-center rounded-xl backdrop-blur-md border border-white/20 shadow-sm transition-all duration-200 bg-white/60 text-slate-500 hover:bg-white/90 hover:text-slate-700 text-xs font-medium pointer-events-auto"
            title="Load Future Dates"
        >
            Load Future Dates
        </button>
      </div>
      
      {days.map((date) => {
          const content = noteContent[date] || '';
          const daysAgo = getDiffInDays(date, today);
          const isFuture = isFutureDate(date);
          
          // Collapsing Logic: 
          // Collapse if: (Past > 0 days [yesterday+] OR Future) AND Empty AND Not Expanded
          const isCollapsible = (daysAgo > 0) || isFuture;
          const isEmpty = !content.trim();
          const isExpanded = expandedDays.has(date);

          if (isCollapsible && isEmpty && !isExpanded) {
              return (
                  <div key={date} className="max-w-3xl mx-auto px-6 py-2">
                      <div className="border-t border-slate-200 mb-2" />
                      <button 
                        onClick={() => handleExpandDay(date)}
                        className="w-full flex items-center gap-4 p-3 rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-all group"
                      >
                          <span className="text-sm font-medium">{formatDateDisplay(date)}</span>
                          <div className="h-px bg-slate-200 flex-1" />
                          <div className="flex items-center gap-1 text-xs opacity-0 group-hover:opacity-100 transition-opacity">
                              <Plus size={14} />
                              <span>Add Note</span>
                          </div>
                      </button>
                  </div>
              );
          }

          return (
            <div key={date}>
                 <DaySection 
                    date={date} 
                    highlightLineIndex={navState?.scrollToIntoDate === date ? navState.scrollToLineIndex : undefined}
                 />
            </div>
          );
      })}

      <div ref={bottomSentinelRef} className="h-12 w-full flex justify-center items-center text-xs text-slate-300">
        Loading Past...
      </div>

      {navState?.fromSearch && (
          <button
          onClick={backToSearch}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-5 py-2.5 rounded-full shadow-xl flex items-center gap-2 z-50 text-sm font-medium hover:bg-blue-700 transition-all"
        >
          <Search size={16} />
          Back to Results
        </button>
      )}

      {showReturnButton && !navState?.fromSearch && (
        <button
          onClick={scrollToToday}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-blue-50 text-blue-600 border border-blue-200 px-5 py-2.5 rounded-xl shadow-xl flex items-center gap-2 z-50 text-sm font-medium hover:bg-blue-100 transition-all"
        >
          Return to Today
        </button>
      )}
    </div>
  );
};
