import {
  createIcons, AudioLines, Plus, Search, ChevronDown, ChevronRight, ChevronLeft, ArrowUpRight,
  MoreHorizontal, Music2, ListMusic, Library, Settings2, PanelLeftClose, PanelLeftOpen,
  FileDown, Printer, GripVertical, X, Check, Clock3, ArrowLeft, LocateFixed,
  Bell, Pencil, Trash2, Copy, LayoutTemplate, Maximize2, Minimize2, Minus, SlidersHorizontal,
  BookOpen, Mic2, ArrowUp, ArrowDown, Download, Upload, Info, ExternalLink, CheckCheck,
  FolderOpen, CircleHelp, Monitor, LoaderCircle, Menu, AlignLeft, Columns2, Save, CircleCheck, RefreshCw, Sun, Moon, Play, Image,
} from 'lucide';

const icons = { AudioLines, Plus, Search, ChevronDown, ChevronRight, ChevronLeft, ArrowUpRight,
  MoreHorizontal, Music2, ListMusic, Library, Settings2, PanelLeftClose, PanelLeftOpen,
  FileDown, Printer, GripVertical, X, Check, Clock3, ArrowLeft, LocateFixed,
  Bell, Pencil, Trash2, Copy, LayoutTemplate, Maximize2, Minimize2, Minus, SlidersHorizontal,
  BookOpen, Mic2, ArrowUp, ArrowDown, Download, Upload, Info, ExternalLink, CheckCheck,
  FolderOpen, CircleHelp, Monitor, LoaderCircle, Menu, AlignLeft, Columns2, Save, CircleCheck, RefreshCw, Sun, Moon, Play, Image };
export const icon = (name, cls = '') => `<i data-lucide="${name}" class="icon ${cls}" aria-hidden="true"></i>`;
export const refreshIcons = () => createIcons({ icons, attrs: { 'stroke-width': 1.65 } });
