import {
  createElement, AudioLines, Plus, Search, ChevronDown, ChevronRight, ChevronLeft, ArrowUpRight,
  MoreHorizontal, Music2, ListMusic, Library, Settings2, PanelLeftClose, PanelLeftOpen,
  FileDown, Printer, GripVertical, X, Check, Clock3, ArrowLeft, LocateFixed,
  Bell, Pencil, Trash2, Copy, LayoutTemplate, Maximize2, Minimize2, Minus, SlidersHorizontal,
  BookOpen, Mic2, ArrowUp, ArrowDown, Download, Upload, Info, CheckCheck,
  FolderOpen, Monitor, LoaderCircle, Menu, AlignLeft, Columns2, Save, CircleCheck, RefreshCw, Sun, Moon, Play, Image,
  Pause, RotateCcw, Eye, History, Headphones, Link2, Unlink, WandSparkles, LogIn, LogOut, Users, KeyRound, FilterX, UserRoundCog,
} from 'lucide';

const icons = { AudioLines, Plus, Search, ChevronDown, ChevronRight, ChevronLeft, ArrowUpRight,
  MoreHorizontal, Music2, ListMusic, Library, Settings2, PanelLeftClose, PanelLeftOpen,
  FileDown, Printer, GripVertical, X, Check, Clock3, ArrowLeft, LocateFixed,
  Bell, Pencil, Trash2, Copy, LayoutTemplate, Maximize2, Minimize2, Minus, SlidersHorizontal,
  BookOpen, Mic2, ArrowUp, ArrowDown, Download, Upload, Info, CheckCheck,
  FolderOpen, Monitor, LoaderCircle, Menu, AlignLeft, Columns2, Save, CircleCheck, RefreshCw, Sun, Moon, Play, Image,
  Pause, RotateCcw, Eye, History, Headphones, Link2, Unlink, WandSparkles, LogIn, LogOut, Users, KeyRound, FilterX, UserRoundCog };
export const icon = (name, cls = '') => `<i data-lucide="${name}" class="icon ${cls}" aria-hidden="true"></i>`;

// Aggiorna solo i segnaposto nuovi, senza ricreare gli SVG di tutta la libreria.
export function refreshIcons(root = document) {
  for (const placeholder of root.querySelectorAll('i[data-lucide]')) {
    const name = placeholder.dataset.lucide;
    const key = name.replace(/(?:^|-)(\w)/g, (_, letter) => letter.toUpperCase());
    const svg = createElement(icons[key]);
    svg.setAttribute('class', `lucide lucide-${name} ${placeholder.className}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('stroke-width', '1.65');
    svg.setAttribute('data-lucide', name);
    placeholder.replaceWith(svg);
  }
}
