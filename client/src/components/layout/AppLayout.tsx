import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle, Bell, ChevronDown, Database, FileBarChart2, GitCompareArrows, LayoutDashboard, LogOut, Menu, Moon, Search,
  Settings, ShieldCheck, Sun, X,
} from 'lucide-react';
import type { ExceptionIssue, Paginated } from '@drvf/shared';
import { api } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/constants';
import { cn, fmtRelative } from '@/lib/utils';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/features/auth/AuthContext';
import { Avatar, Button, SeverityBadge } from '@/components/ui';

type IssueList = Paginated<ExceptionIssue> & { counts: Record<string, number> };

const NAV = [
  { section: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    section: 'Data Quality',
    items: [
      { to: '/data-sources', label: 'Data Sources', icon: Database },
      { to: '/validation-rules', label: 'Validation Rules', icon: ShieldCheck },
      { to: '/reconciliation', label: 'Reconciliation Jobs', icon: GitCompareArrows },
      { to: '/exceptions', label: 'Exceptions', icon: AlertTriangle, badge: true },
    ],
  },
  {
    section: 'Insights',
    items: [
      { to: '/reports', label: 'Reports', icon: FileBarChart2 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/30">
        <GitCompareArrows className="size-4.5" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-tight">DRVF</div>
          <div className="text-[11px] text-fg-subtle">Reconcile · Validate</div>
        </div>
      )}
    </div>
  );
}

function useOpenIssueCounts() {
  return useQuery({
    queryKey: ['issues', 'nav-counts'],
    queryFn: () => api.get<IssueList>('/exceptions', { status: 'active', sort: 'severity', pageSize: 6 }),
    refetchInterval: 60_000,
  });
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { data } = useOpenIssueCounts();
  const active = data ? data.counts.open + data.counts.in_progress : undefined;
  const { user } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-6"><Logo /></div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">{group.section}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                      isActive ? 'bg-primary-soft text-primary' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-primary" />}
                      <item.icon className="size-[18px]" />
                      <span className="flex-1">{item.label}</span>
                      {'badge' in item && active !== undefined && active > 0 && (
                        <span className="rounded-md bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">{active}</span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-2xl border border-border bg-gradient-to-br from-primary-soft to-transparent p-4">
        <div className="text-[13px] font-semibold">Real Estate Demo</div>
        <p className="mt-1 text-xs text-fg-muted">6 sources · Yardi, SAP RE-FX, FacilityOS, IoT &amp; Excel.</p>
      </div>
      {user && (
        <div className="flex items-center gap-3 border-t border-border px-5 py-4">
          <Avatar name={user.name} color={user.avatarColor} size="sm" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13px] font-semibold">{user.name}</div>
            <div className="truncate text-[11px] text-fg-subtle">{ROLE_LABEL[user.role]}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function useClickOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onOutside();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onOutside]);
  return ref;
}

function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  const { data } = useOpenIssueCounts();
  const navigate = useNavigate();
  const critical = data?.counts.critical ?? 0;
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" aria-label="Notifications" onClick={() => setOpen((o) => !o)}>
        <Bell className="size-[18px]" />
        {critical > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-danger ring-2 ring-surface" />}
      </Button>
      {open && (
        <div className="animate-scale-in absolute right-0 z-40 mt-2 w-[22rem] overflow-hidden rounded-2xl border border-border bg-surface shadow-lift">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm font-semibold">Priority exceptions</span>
            <span className="text-xs text-fg-muted">{critical} critical open</span>
          </div>
          <div className="max-h-80 divide-y divide-border overflow-y-auto">
            {data?.items.map((i) => (
              <button
                key={i.id}
                className="flex w-full cursor-pointer flex-col gap-1 px-4 py-3 text-left hover:bg-surface-2"
                onClick={() => { setOpen(false); navigate(`/exceptions?issue=${i.id}`); }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-fg-subtle">{i.code}</span>
                  <SeverityBadge severity={i.severity} />
                </div>
                <span className="line-clamp-2 text-[13px] font-medium">{i.title}</span>
                <span className="text-[11px] text-fg-subtle">{fmtRelative(i.createdAt)}</span>
              </button>
            ))}
          </div>
          <button className="w-full cursor-pointer border-t border-border py-2.5 text-[13px] font-medium text-primary hover:bg-surface-2" onClick={() => { setOpen(false); navigate('/exceptions'); }}>
            View all exceptions
          </button>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <div className="relative" ref={ref}>
      <button className="flex cursor-pointer items-center gap-2 rounded-xl py-1 pr-2 pl-1 hover:bg-surface-2" onClick={() => setOpen((o) => !o)}>
        <Avatar name={user.name} color={user.avatarColor} size="sm" />
        <span className="hidden text-[13px] font-medium md:block">{user.name.split(' ')[0]}</span>
        <ChevronDown className="hidden size-4 text-fg-subtle md:block" />
      </button>
      {open && (
        <div className="animate-scale-in absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-border bg-surface p-1.5 shadow-lift">
          <div className="px-3 py-2.5">
            <div className="text-sm font-semibold">{user.name}</div>
            <div className="text-xs text-fg-muted">{user.email}</div>
            <div className="mt-1 text-[11px] text-fg-subtle">{user.title}</div>
          </div>
          <div className="my-1 h-px bg-border" />
          <button className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2" onClick={() => { setOpen(false); navigate('/settings'); }}>
            <Settings className="size-4" /> Settings
          </button>
          <button className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-soft" onClick={logout}>
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useState('');

  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <div className="min-h-screen">
      <aside className="glass fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border lg:block">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="animate-fade-in absolute inset-y-0 left-0 w-72 border-r border-border bg-surface shadow-lift">
            <Button variant="ghost" size="icon" className="absolute top-4 right-3" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="size-4" />
            </Button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="glass sticky top-0 z-20 border-b border-border">
          <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="size-5" />
            </Button>
            <div className="lg:hidden"><Logo compact /></div>
            <form
              className="relative ml-auto max-w-md flex-1 sm:ml-0"
              onSubmit={(e) => {
                e.preventDefault();
                if (search.trim()) navigate(`/exceptions?search=${encodeURIComponent(search.trim())}`);
              }}
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exceptions, records (e.g. PRP-1007, TNT-1043)…"
                className="h-10 w-full rounded-xl border border-border bg-surface/70 pr-3 pl-9 text-sm placeholder:text-fg-subtle focus:border-primary focus:ring-4 focus:ring-primary/15 focus:outline-none"
              />
            </form>
            <div className="ml-auto flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme" title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
                {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
              </Button>
              <NotificationsMenu />
              <div className="mx-1 hidden h-6 w-px bg-border sm:block" />
              <UserMenu />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
