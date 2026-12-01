'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check, ChevronDown, Globe, Moon, Sun } from 'lucide-react';
import { CitewardLogo } from './logo';
import { DICTIONARIES, LocaleCode, useI18n } from '@/lib/i18n';

type ThemeMode = 'system' | 'light' | 'dark';

export function SiteHeader() {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [langOpen, setLangOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('citeward_theme') as ThemeMode | null;
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
        document.documentElement.dataset.theme = saved;
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!langOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [langOpen]);

  const applyTheme = (next: ThemeMode) => {
    setTheme(next);
    const root = document.documentElement;
    try {
      if (next === 'system') {
        delete root.dataset.theme;
        localStorage.removeItem('citeward_theme');
      } else {
        root.dataset.theme = next;
        localStorage.setItem('citeward_theme', next);
      }
    } catch {}
  };

  const primaryNav = [
    { href: '/', label: t.nav.overview, exact: true },
    { href: '/studio', label: t.nav.studio, exact: false },
    { href: '/paraphrase', label: t.nav.paraphrase, exact: false },
    { href: '/matrix', label: t.nav.matrix, exact: false },
  ];

  const auditNav = [
    { href: '/benchmark', label: t.nav.benchmark, exact: false },
    { href: '/verify', label: t.nav.verify, exact: false },
    { href: '/deck', label: t.nav.deck, exact: false },
  ];

  const allNav = [...primaryNav, ...auditNav];

  return (
    <header
      className="sticky top-0 border-b border-[var(--cw-rule-2)] bg-[var(--cw-raised)]/95 backdrop-blur-md"
      style={{ zIndex: 'var(--z-sticky)' }}
    >
      {/* Signature 2px Scriptorium Triad Hairline */}
      <div className="h-[2px] w-full" style={{ background: 'var(--cw-triad-rule)' }} />

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-[58px] flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link href="/" className="focus:outline-none shrink-0">
            <CitewardLogo size={28} />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-stretch h-[58px] gap-1"
          >
            {primaryNav.map((item) => {
              const active = item.exact
                ? pathname === '/'
                : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex items-center px-3 text-xs whitespace-nowrap border-b-2 transition-colors ${
                    active
                      ? 'border-[var(--cw-signal)] text-[var(--cw-ink)] font-semibold'
                      : 'border-transparent text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)] font-medium'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}

            <span
              aria-hidden="true"
              className="self-center h-5 w-px bg-[var(--cw-rule-2)] mx-2"
            />

            {auditNav.map((item) => {
              const active = item.exact
                ? pathname === '/'
                : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex items-center px-3 text-xs whitespace-nowrap border-b-2 transition-colors ${
                    active
                      ? 'border-[var(--cw-signal)] text-[var(--cw-ink)] font-semibold'
                      : 'border-transparent text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)] font-medium'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Custom Accessible Multi-Locale Switcher */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              aria-label={t.nav.languageLabel}
              aria-expanded={langOpen}
              aria-haspopup="listbox"
              onClick={() => setLangOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] hover:border-[var(--cw-ink-3)] text-xs text-[var(--cw-ink)] font-medium cursor-pointer transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--cw-corpus-ink)]" />
              <span className="cw-mono font-bold uppercase">{locale}</span>
              <span className="hidden sm:inline text-[var(--cw-ink-3)]">
                · {DICTIONARIES[locale].localeLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--cw-ink-3)]" />
            </button>

            {langOpen && (
              <div
                role="listbox"
                aria-label={t.nav.languageLabel}
                style={{ zIndex: 'var(--z-dropdown)' }}
                className="absolute end-0 mt-1.5 w-48 rounded-[8px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] shadow-[var(--cw-e3)] py-1"
              >
                {(Object.keys(DICTIONARIES) as LocaleCode[]).map((code) => {
                  const selected = code === locale;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setLocale(code);
                        setLangOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--cw-signal-wash)] text-[var(--cw-signal-ink)] font-semibold'
                          : 'text-[var(--cw-ink-2)] hover:bg-[var(--cw-sunken)] hover:text-[var(--cw-ink)]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="cw-mono text-[10px] font-bold uppercase w-5 text-[var(--cw-ink-3)]">
                          {code}
                        </span>
                        <span>{DICTIONARIES[code].localeLabel}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-[var(--cw-signal)]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Crisp Light / Dark Surface Toggle */}
          <div
            role="radiogroup"
            aria-label="Color theme mode"
            className="inline-flex items-center rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] p-0.5"
          >
            {(['light', 'dark'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={theme === m}
                onClick={() => applyTheme(m)}
                className={`inline-flex items-center gap-1 min-h-[30px] cw-mono text-[11px] px-2.5 py-0.5 rounded-[3px] transition-colors cursor-pointer ${
                  theme === m
                    ? 'bg-[var(--cw-ink)] text-[var(--cw-paper)] font-semibold'
                    : 'text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                }`}
              >
                {m === 'light' ? (
                  <Sun className="w-3 h-3" />
                ) : (
                  <Moon className="w-3 h-3" />
                )}
                <span className="hidden sm:inline">
                  {m === 'light' ? t.nav.themeLight : t.nav.themeDark}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Horizontal Tab Rail for Mobile / Tablet */}
      <div className="flex xl:hidden items-stretch px-4 border-t border-[var(--cw-rule)] bg-[var(--cw-sunken)] overflow-x-auto gap-1">
        {allNav.map((item) => {
          const active = item.exact
            ? pathname === '/'
            : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center min-h-[44px] px-3 text-xs whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-[var(--cw-signal)] text-[var(--cw-ink)] font-semibold'
                  : 'border-transparent text-[var(--cw-ink-2)] hover:text-[var(--cw-ink)]'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}
