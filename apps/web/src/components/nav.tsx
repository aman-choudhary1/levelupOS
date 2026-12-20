import DashboardRounded from '@mui/icons-material/DashboardRounded';
import WbSunnyRounded from '@mui/icons-material/WbSunnyRounded';
import QueryStatsRounded from '@mui/icons-material/QueryStatsRounded';
import EventNoteRounded from '@mui/icons-material/EventNoteRounded';
import TimerRounded from '@mui/icons-material/TimerRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import SchoolRounded from '@mui/icons-material/SchoolRounded';
import RouteRounded from '@mui/icons-material/RouteRounded';
import DataObjectRounded from '@mui/icons-material/DataObjectRounded';
import HubRounded from '@mui/icons-material/HubRounded';
import PsychologyRounded from '@mui/icons-material/PsychologyRounded';
import SmartDisplayRounded from '@mui/icons-material/SmartDisplayRounded';
import WorkRounded from '@mui/icons-material/WorkRounded';
import RocketLaunchRounded from '@mui/icons-material/RocketLaunchRounded';
import LocalFireDepartmentRounded from '@mui/icons-material/LocalFireDepartmentRounded';
import FlagRounded from '@mui/icons-material/FlagRounded';
import MenuBookRounded from '@mui/icons-material/MenuBookRounded';
import AutoStoriesRounded from '@mui/icons-material/AutoStoriesRounded';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import RecordVoiceOverRounded from '@mui/icons-material/RecordVoiceOverRounded';
import TrackChangesRounded from '@mui/icons-material/TrackChangesRounded';
import ModelTrainingRounded from '@mui/icons-material/ModelTrainingRounded';
import type { ReactNode } from 'react';

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  keywords?: string;
}
export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Today',
    items: [
      { to: '/today', label: 'Today', icon: <WbSunnyRounded />, shortcut: 'g t', keywords: 'plan my day time block shutdown schedule' },
      { to: '/readiness', label: 'Mission control', icon: <TrackChangesRounded />, shortcut: 'g m', keywords: 'readiness score am i ready next action what now marks estimate' },
      { to: '/dashboard', label: 'Dashboard', icon: <DashboardRounded />, shortcut: 'g d', keywords: 'home overview' },
      { to: '/planner', label: 'Planner', icon: <EventNoteRounded />, shortcut: 'g p', keywords: 'tasks calendar schedule time blocking' },
      { to: '/focus', label: 'Focus', icon: <TimerRounded />, shortcut: 'g f', keywords: 'pomodoro timer study session' },
      { to: '/revisions', label: 'Revisions', icon: <ReplayRounded />, shortcut: 'g r', keywords: 'spaced repetition review' },
    ],
  },
  {
    section: 'Learn',
    items: [
      { to: '/exam', label: 'CSPDCL Exam', icon: <SchoolRounded />, shortcut: 'g e', keywords: 'cspdcl programmer mock syllabus' },
      { to: '/learn', label: 'Roadmaps', icon: <RouteRounded />, shortcut: 'g l', keywords: 'learning custom roadmap' },
      { to: '/dsa', label: 'DSA', icon: <DataObjectRounded />, shortcut: 'g a', keywords: 'leetcode problems algorithms' },
      { to: '/system-design', label: 'System Design', icon: <HubRounded />, shortcut: 'g s', keywords: 'hld lld architecture' },
      { to: '/ai-learning', label: 'AI Engineering', icon: <PsychologyRounded />, shortcut: 'g i', keywords: 'ml llm rag agents' },
      { to: '/ai-course', label: 'AI from Scratch', icon: <ModelTrainingRounded />, shortcut: 'g c', keywords: 'ai engineering from scratch course lessons phases transformers llm mcp agents' },
      { to: '/playlists', label: 'Playlists', icon: <SmartDisplayRounded />, shortcut: 'g v', keywords: 'youtube videos course watch' },
    ],
  },
  {
    section: 'Career',
    items: [
      { to: '/growth', label: 'Growth lab', icon: <TrackChangesRounded />, keywords: 'job switch skill gaps mock interview coach weekly recall' },
      { to: '/jobs', label: 'Jobs', icon: <WorkRounded />, shortcut: 'g j', keywords: 'applications interviews kanban' },
      { to: '/projects', label: 'Projects', icon: <RocketLaunchRounded />, shortcut: 'g o', keywords: 'portfolio github milestones' },
      { to: '/english', label: 'English & confidence', icon: <RecordVoiceOverRounded />, shortcut: 'g g', keywords: 'speaking interview communication fluency hr mock star' },
    ],
  },
  {
    section: 'Growth',
    items: [
      { to: '/habits', label: 'Habits', icon: <LocalFireDepartmentRounded />, shortcut: 'g h', keywords: 'streak gym reading' },
      { to: '/goals', label: 'Goals', icon: <FlagRounded />, keywords: 'okr targets' },
      { to: '/journal', label: 'Journal', icon: <MenuBookRounded />, shortcut: 'g w', keywords: 'daily weekly review reflection' },
      { to: '/notes', label: 'Knowledge', icon: <AutoStoriesRounded />, shortcut: 'g n', keywords: 'notes snippets bookmarks' },
    ],
  },
  {
    section: 'Insights',
    items: [
      { to: '/analytics', label: 'Analytics', icon: <InsightsRounded />, shortcut: 'g y', keywords: 'reports charts stats' },
      { to: '/time-audit', label: 'Time audit', icon: <QueryStatsRounded />, shortcut: 'g u', keywords: 'planned actual distractions estimates' },
    ],
  },
  { section: 'Mentor', items: [
      { to: '/assistant', label: 'Assistant', icon: <AutoAwesomeRounded />, keywords: 'ai quiz explain' },
      { to: '/settings', label: 'Settings', icon: <SettingsRounded />, shortcut: 'g ,', keywords: 'profile theme export backup' },
    ],
  },
];
export const ALL_NAV = NAV.flatMap((s) => s.items);
