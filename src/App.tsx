import React, { useState, useEffect } from 'react';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  serverTimestamp, 
  Timestamp,
  User
} from './firebase';
import { 
  Plus, 
  CheckCircle2, 
  Circle, 
  Clock, 
  User as UserIcon, 
  LogOut, 
  LayoutDashboard, 
  ChevronRight,
  RotateCcw,
  Hand,
  Settings,
  UserPlus,
  Edit2,
  Calendar,
  MessageSquare,
  Paperclip
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { cn } from './lib/utils';

// --- Types ---
interface Task {
  id: string;
  title: string;
  description?: string;
  created_by: string;
  creator_name: string;
  claimed_by?: string;
  claimed_name?: string;
  status: 'open' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  due_date?: Timestamp;
  estimate?: string;
  created_at: Timestamp;
  completed_at?: Timestamp;
}

interface Notification {
  id: string;
  type: 'created' | 'assigned' | 'completed' | 'done';
  message: string;
  task_id: string;
  task_title: string;
  user_id: string;
  user_name: string;
  created_at: Timestamp;
  read: boolean;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatar_url?: string;
  created_at: Timestamp;
}

// --- Components ---

const Button = ({ 
  children, 
  onClick, 
  variant = 'primary', 
  className, 
  disabled,
  type = 'button',
  title
}: { 
  children: React.ReactNode; 
  onClick?: () => void | Promise<void>; 
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'; 
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
}) => {
  const variants = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm',
    secondary: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
    outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-500 text-white hover:bg-rose-600 shadow-sm',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
};

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden', className)}>
    {children}
  </div>
);

const Modal = ({ isOpen, onClose, title, children, onDone, doneLabel = "Done" }: { isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode; onDone?: () => void; doneLabel?: string }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/90 backdrop-blur-xl">
      <motion.div 
        initial={{ opacity: 0, y: 100 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 100 }}
        className="bg-[#0A0A0A] rounded-t-[3.5rem] sm:rounded-[3.5rem] w-full max-w-md shadow-2xl overflow-hidden border-t border-white/10 sm:border"
      >
        <div className="px-8 pt-10 pb-6 flex justify-between items-center">
          <button onClick={onClose} className="text-indigo-500 font-medium text-base hover:opacity-70 transition-opacity">Cancel</button>
          <h3 className="text-lg font-bold text-white tracking-tight">{title}</h3>
          {onDone ? (
            <button onClick={onDone} className="text-indigo-500 font-bold text-base hover:opacity-70 transition-opacity">{doneLabel}</button>
          ) : (
            <div className="w-12" />
          )}
        </div>
        <div className="px-8 pb-12 max-h-[80vh] overflow-y-auto scrollbar-hide">{children}</div>
      </motion.div>
    </div>
  );
};

// --- Helpers ---
const getMillis = (ts: any) => {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts instanceof Date) return ts.getTime();
  if (ts.seconds) return ts.seconds * 1000;
  return null;
};

const formatDate = (ts: any, formatStr: string = 'dd MMM') => {
  if (!ts) return 'Just now';
  try {
    if (typeof ts.toDate === 'function') return format(ts.toDate(), formatStr);
    if (ts instanceof Date) return format(ts, formatStr);
    if (ts.seconds) return format(new Date(ts.seconds * 1000), formatStr);
    return format(new Date(ts), formatStr);
  } catch (e) {
    return 'Invalid Date';
  }
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedTaskForAssign, setSelectedTaskForAssign] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'tasks' | 'profile' | 'settings'>('tasks');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showToast, setShowToast] = useState<{ message: string; type: string } | null>(null);
  const [newTask, setNewTask] = useState<{ title: string; description: string; assignedTo: UserProfile | null; priority: 'low' | 'medium' | 'high'; due_date: string; estimate: string }>({ 
    title: '', 
    description: '', 
    assignedTo: null,
    priority: 'medium',
    due_date: '',
    estimate: ''
  });
  const [editingName, setEditingName] = useState('');

  // Auth & Profile
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const userDoc = await getDoc(doc(db, 'users', u.uid));
        if (!userDoc.exists()) {
          const newProfile = {
            id: u.uid,
            name: u.displayName || 'Household Member',
            email: u.email || '',
            avatar_url: u.photoURL || undefined,
            created_at: serverTimestamp() as Timestamp,
          };
          await setDoc(doc(db, 'users', u.uid), newProfile);
          setProfile(newProfile as UserProfile);
        } else {
          setProfile(userDoc.data() as UserProfile);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Real-time Tasks
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'tasks'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const taskList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Task));
      
      // Sort in memory: due_date (asc, nulls last) then created_at (desc)
      const sortedTasks = taskList.sort((a, b) => {
        const dateA = getMillis(a.due_date) ?? Infinity;
        const dateB = getMillis(b.due_date) ?? Infinity;
        
        if (dateA !== dateB) return dateA - dateB;
        
        const createdA = getMillis(a.created_at) ?? 0;
        const createdB = getMillis(b.created_at) ?? 0;
        return createdB - createdA;
      });
      
      setTasks(sortedTasks);
    }, (err) => handleFirestoreError(err, 'listen', 'tasks'));
    return unsubscribe;
  }, [user]);

  // Real-time Users
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users'), orderBy('name', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const userList = snapshot.docs.map(doc => doc.data() as UserProfile);
      setAllUsers(userList);
    }, (err) => handleFirestoreError(err, 'listen', 'users'));
    return unsubscribe;
  }, [user]);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Login failed', err);
    }
  };

  const handleLogout = () => signOut(auth);

  const updateProfileName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingName.trim()) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        name: editingName.trim()
      });
      setIsProfileModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, 'update', `users/${user.uid}`);
    }
  };

  const addNotification = async (type: Notification['type'], taskTitle: string, taskId: string, targetUserId?: string, targetUserName?: string) => {
    if (!user || !profile) return;
    try {
      await addDoc(collection(db, 'notifications'), {
        type,
        task_id: taskId,
        task_title: taskTitle,
        user_id: user.uid,
        user_name: profile.name,
        target_user_id: targetUserId || null,
        target_user_name: targetUserName || null,
        created_at: serverTimestamp(),
        read: false,
      });
      
      const message = type === 'created' ? `Task "${taskTitle}" created` :
                      type === 'assigned' ? `Task "${taskTitle}" assigned to ${targetUserName || 'someone'}` :
                      type === 'completed' ? `Task "${taskTitle}" completed` :
                      `Task "${taskTitle}" marked as done`;
      
      setShowToast({ message, type });
      setTimeout(() => setShowToast(null), 3000);
    } catch (err) {
      handleFirestoreError(err, 'create', 'notifications');
    }
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.title.trim() || !user || !profile) return;

    try {
      const taskData: any = {
        title: newTask.title,
        description: newTask.description,
        created_by: user.uid,
        creator_name: profile.name,
        status: newTask.assignedTo ? 'in_progress' : 'open',
        priority: newTask.priority,
        estimate: newTask.estimate,
        created_at: serverTimestamp(),
      };

      if (newTask.due_date) {
        taskData.due_date = Timestamp.fromDate(new Date(newTask.due_date));
      }

      if (newTask.assignedTo) {
        taskData.claimed_by = newTask.assignedTo.id;
        taskData.claimed_name = newTask.assignedTo.name;
      }

      const docRef = await addDoc(collection(db, 'tasks'), taskData);
      await addNotification('created', newTask.title, docRef.id, newTask.assignedTo?.id, newTask.assignedTo?.name);
      
      setNewTask({ 
        title: '', 
        description: '', 
        assignedTo: null,
        priority: 'medium',
        due_date: '',
        estimate: ''
      });
      setIsModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, 'create', 'tasks');
    }
  };

  const claimTask = async (taskId: string, taskTitle: string) => {
    if (!user || !profile) return;
    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        status: 'in_progress',
        claimed_by: user.uid,
        claimed_name: profile.name,
      });
      await addNotification('assigned', taskTitle, taskId, user.uid, profile.name);
    } catch (err) {
      handleFirestoreError(err, 'update', `tasks/${taskId}`);
    }
  };

  const assignTask = async (taskId: string, taskTitle: string, targetUser: UserProfile) => {
    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        status: 'in_progress',
        claimed_by: targetUser.id,
        claimed_name: targetUser.name,
      });
      await addNotification('assigned', taskTitle, taskId, targetUser.id, targetUser.name);
      setIsAssignModalOpen(false);
      setSelectedTaskForAssign(null);
    } catch (err) {
      handleFirestoreError(err, 'update', `tasks/${taskId}`);
    }
  };

  const completeTask = async (taskId: string, taskTitle: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task || task.claimed_by !== user?.uid) {
      setShowToast({ message: "Only the person assigned to this task can complete it.", type: 'error' });
      setTimeout(() => setShowToast(null), 3000);
      return;
    }
    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        status: 'done',
        completed_at: serverTimestamp(),
      });
      await addNotification('completed', taskTitle, taskId);
    } catch (err) {
      handleFirestoreError(err, 'update', `tasks/${taskId}`);
    }
  };

  const reopenTask = async (taskId: string, taskTitle: string) => {
    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        status: 'open',
        claimed_by: null,
        claimed_name: null,
        completed_at: null,
      });
      await addNotification('created', taskTitle, taskId);
    } catch (err) {
      handleFirestoreError(err, 'update', `tasks/${taskId}`);
    }
  };

  const handleFirestoreError = (error: any, operation: string, path: string) => {
    console.error(`Firestore ${operation} failed at ${path}:`, error);
    if (error.code === 'permission-denied') {
      setShowToast({ message: "Permission denied. Please check your access.", type: 'error' });
    } else {
      setShowToast({ message: `Error: ${error.message}`, type: 'error' });
    }
    setTimeout(() => setShowToast(null), 3000);
  };

  // Real-time Notifications
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'notifications'), orderBy('created_at', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const notifList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Notification));
      setNotifications(notifList);
    }, (err) => handleFirestoreError(err, 'listen', 'notifications'));
    return unsubscribe;
  }, [user]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-indigo-600 rounded-3xl flex items-center justify-center mb-8 shadow-xl shadow-indigo-200">
          <LayoutDashboard className="w-10 h-10 text-white" />
        </div>
        <h1 className="text-4xl font-bold text-slate-900 mb-4 tracking-tight">Household Board</h1>
        <p className="text-slate-500 mb-8 max-w-xs text-lg">
          A shared space for your home. Pure utility, no hierarchy.
        </p>
        <Button onClick={handleLogin} className="w-full max-w-xs py-4 text-lg rounded-2xl">
          Sign in with Google
        </Button>
      </div>
    );
  }

  const openTasks = tasks.filter(t => t.status === 'open');
  const claimedTasks = tasks.filter(t => t.status === 'in_progress');
  const doneTasks = tasks.filter(t => t.status === 'done');

  return (
    <div className="min-h-screen bg-black text-white font-sans selection:bg-indigo-500/30">
      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div
            initial={{ opacity: 0, y: 50, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 50, x: '-50%' }}
            className="fixed bottom-24 left-1/2 z-[100] px-6 py-3 rounded-2xl bg-white text-black shadow-2xl flex items-center gap-3 font-bold text-sm min-w-[280px]"
          >
            <div className={cn(
              "w-2 h-2 rounded-full",
              showToast.type === 'completed' ? "bg-emerald-500" : "bg-indigo-500"
            )} />
            <span className="flex-1">{showToast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-md mx-auto min-h-screen bg-black text-white pb-32">
        {activeTab === 'dashboard' && (
          <div className="p-8 pt-16 space-y-12">
            <header>
              <h1 className="text-6xl font-black leading-[0.9] tracking-tighter mb-4">
                DASH<br/>BOARD
              </h1>
              <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">Household Statistics</p>
            </header>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-[#1C1C1E] p-6 rounded-[2rem] space-y-2 border border-white/5">
                <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Open</p>
                <p className="text-4xl font-black">{tasks.filter(t => t.status === 'open').length}</p>
              </div>
              <div className="bg-[#B4D4FF] p-6 rounded-[2rem] space-y-2 text-black border border-white/5">
                <p className="text-[10px] font-black text-black/20 uppercase tracking-widest">In Progress</p>
                <p className="text-4xl font-black">{tasks.filter(t => t.status === 'in_progress').length}</p>
              </div>
              <div className="bg-[#1C1C1E] p-6 rounded-[2rem] space-y-2 col-span-2 border border-white/5">
                <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Completed</p>
                <p className="text-4xl font-black">{tasks.filter(t => t.status === 'done').length}</p>
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-xs font-black uppercase tracking-[0.3em] text-white/40">Recent Activity</h3>
              <div className="space-y-4">
                {notifications.slice(0, 5).map(n => (
                  <div key={n.id} className="flex items-center gap-4 p-4 rounded-[1.5rem] bg-white/5 border border-white/5">
                    <div className={cn(
                      "w-2 h-2 rounded-full",
                      n.type === 'completed' ? "bg-emerald-500" : "bg-indigo-500"
                    )} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold truncate">{n.message}</p>
                      <p className="text-[10px] text-white/20 font-bold">{n.created_at ? format(n.created_at.toDate(), 'HH:mm • dd MMM') : 'Just now'}</p>
                    </div>
                  </div>
                ))}
                {notifications.length === 0 && (
                  <p className="text-[10px] font-bold text-white/20 uppercase tracking-widest text-center py-8">No recent activity</p>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tasks' && (
          <div className="p-8 pt-16 space-y-12">
            <header className="flex justify-between items-start">
              <div>
                <h1 className="text-6xl font-black leading-[0.9] tracking-tighter mb-4">
                  MANAGE<br/>YOUR TASKS
                </h1>
                <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">Household Board</p>
              </div>
              <button 
                onClick={() => {
                  setEditingName(profile?.name || '');
                  setIsProfileModalOpen(true);
                }}
                className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center group hover:border-white/20 transition-all"
              >
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserIcon className="w-5 h-5 text-white/20 group-hover:text-white/40 transition-colors" />
                )}
              </button>
            </header>

            {/* Date Picker */}
            <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-8 px-8">
              {[...Array(7)].map((_, i) => {
                const date = new Date();
                date.setDate(date.getDate() + i);
                const isToday = i === 0;
                return (
                  <div 
                    key={i}
                    className={cn(
                      "flex flex-col items-center justify-center min-w-[64px] h-[84px] rounded-[2rem] border transition-all",
                      isToday ? "bg-white text-black border-white" : "bg-transparent text-white/40 border-white/10"
                    )}
                  >
                    <span className="text-[10px] font-black uppercase tracking-widest mb-1">{format(date, 'EEE')}</span>
                    <span className="text-xl font-black">{format(date, 'dd')}</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-white/40">Active Tasks</h3>
                <span className="text-[10px] font-black text-white/20">{tasks.filter(t => t.status !== 'done').length} Total</span>
              </div>
              
              <div className="grid grid-cols-1 gap-6">
                <AnimatePresence mode="popLayout">
                  {tasks.filter(t => t.status !== 'done').map((task, idx) => (
                    <TaskCard 
                      key={task.id}
                      task={task}
                      variant={idx % 2 === 0 ? 'light' : 'dark'}
                      onAction={() => {
                        if (task.status === 'open') claimTask(task.id, task.title);
                        else completeTask(task.id, task.title);
                      }}
                      onSecondaryAction={() => {
                        if (task.status === 'in_progress') reopenTask(task.id, task.title);
                        else {
                          setSelectedTaskForAssign(task.id);
                          setIsAssignModalOpen(true);
                        }
                      }}
                      actionLabel={task.status === 'open' ? "Claim" : "Finish"}
                      actionIcon={task.status === 'open' ? <Hand className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                      secondaryActionLabel={task.status === 'in_progress' ? "Unclaim" : "Assign"}
                      secondaryActionIcon={task.status === 'in_progress' ? <RotateCcw className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                      actionDisabled={task.status === 'in_progress' && task.claimed_by !== user?.uid}
                    />
                  ))}
                </AnimatePresence>
                {tasks.filter(t => t.status !== 'done').length === 0 && (
                  <div className="py-20 text-center">
                    <div className="w-20 h-20 bg-white/5 rounded-[2.5rem] flex items-center justify-center mx-auto mb-6">
                      <LayoutDashboard className="w-8 h-8 text-white/20" />
                    </div>
                    <p className="text-white/40 font-bold uppercase tracking-widest text-xs">No active tasks</p>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-6 pt-8">
              <h3 className="text-xs font-black uppercase tracking-[0.3em] text-white/40">Completed</h3>
              <div className="grid grid-cols-1 gap-6">
                <AnimatePresence mode="popLayout">
                  {tasks.filter(t => t.status === 'done').map((task) => (
                    <TaskCard 
                      key={task.id}
                      task={task}
                      isDone
                      onAction={() => reopenTask(task.id, task.title)}
                      actionLabel="Reopen"
                      actionIcon={<RotateCcw className="w-4 h-4" />}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="p-8 pt-16 space-y-12">
            <header>
              <h1 className="text-6xl font-black leading-[0.9] tracking-tighter mb-4">
                PRO<br/>FILE
              </h1>
              <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">Your Information</p>
            </header>

            <div className="flex flex-col items-center space-y-6 py-8">
              <div className="w-32 h-32 rounded-[3rem] bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserIcon className="w-12 h-12 text-white/20" />
                )}
              </div>
              <div className="text-center space-y-2">
                <h2 className="text-3xl font-black tracking-tight">{profile?.name}</h2>
                <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">{profile?.email}</p>
              </div>
            </div>

            <div className="space-y-4">
              <Button onClick={() => {
                setEditingName(profile?.name || '');
                setIsProfileModalOpen(true);
              }} className="w-full py-6 rounded-[2rem] bg-white text-black font-black uppercase tracking-widest text-xs">Edit Profile</Button>
              <Button onClick={handleLogout} variant="outline" className="w-full py-6 rounded-[2rem] border-white/10 text-white font-black uppercase tracking-widest text-xs hover:bg-white/5">Log Out</Button>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="p-8 pt-16 space-y-12">
            <header>
              <h1 className="text-6xl font-black leading-[0.9] tracking-tighter mb-4">
                SETT<br/>INGS
              </h1>
              <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">App Preferences</p>
            </header>

            <div className="space-y-4">
              <div className="p-6 rounded-[2rem] bg-[#1C1C1E] border border-white/5 flex items-center justify-between">
                <div className="space-y-1">
                  <p className="font-bold">Notifications</p>
                  <p className="text-[10px] font-bold text-white/20 uppercase tracking-widest">Real-time alerts</p>
                </div>
                <div className="w-12 h-6 bg-indigo-600 rounded-full flex items-center px-1">
                  <div className="w-4 h-4 bg-white rounded-full ml-auto" />
                </div>
              </div>
              <div className="p-6 rounded-[2rem] bg-[#1C1C1E] border border-white/5 flex items-center justify-between">
                <div className="space-y-1">
                  <p className="font-bold">Dark Mode</p>
                  <p className="text-[10px] font-bold text-white/20 uppercase tracking-widest">Always on</p>
                </div>
                <div className="w-12 h-6 bg-indigo-600 rounded-full flex items-center px-1">
                  <div className="w-4 h-4 bg-white rounded-full ml-auto" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Navigation */}
        <div className="fixed bottom-0 left-0 right-0 p-6 z-50 pointer-events-none">
          <div className="max-w-md mx-auto h-20 bg-[#1C1C1E]/80 backdrop-blur-2xl rounded-[2.5rem] border border-white/10 flex items-center justify-around px-4 pointer-events-auto shadow-2xl">
            <button 
              onClick={() => setActiveTab('dashboard')}
              className={cn("p-4 rounded-2xl transition-all", activeTab === 'dashboard' ? "text-white bg-white/10" : "text-white/20 hover:text-white/40")}
            >
              <LayoutDashboard className="w-6 h-6" />
            </button>
            <button 
              onClick={() => setActiveTab('tasks')}
              className={cn("p-4 rounded-2xl transition-all", activeTab === 'tasks' ? "text-white bg-white/10" : "text-white/20 hover:text-white/40")}
            >
              <CheckCircle2 className="w-6 h-6" />
            </button>
            <div className="relative -top-12">
              <button 
                onClick={() => setIsModalOpen(true)}
                className="w-20 h-20 bg-white text-black rounded-[2.5rem] flex items-center justify-center shadow-2xl shadow-white/20 hover:scale-105 active:scale-95 transition-all"
              >
                <Plus className="w-10 h-10" />
              </button>
            </div>
            <button 
              onClick={() => setActiveTab('profile')}
              className={cn("p-4 rounded-2xl transition-all", activeTab === 'profile' ? "text-white bg-white/10" : "text-white/20 hover:text-white/40")}
            >
              <UserIcon className="w-6 h-6" />
            </button>
            <button 
              onClick={() => setActiveTab('settings')}
              className={cn("p-4 rounded-2xl transition-all", activeTab === 'settings' ? "text-white bg-white/10" : "text-white/20 hover:text-white/40")}
            >
              <Settings className="w-6 h-6" />
            </button>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title="New Task"
        onDone={() => {
          const form = document.getElementById('create-task-form') as HTMLFormElement;
          form?.requestSubmit();
        }}
      >
        <form id="create-task-form" onSubmit={createTask} className="space-y-8">
          <div className="space-y-6">
            <div>
              <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Title</label>
              <input
                autoFocus
                type="text"
                required
                placeholder="Website cover"
                className="w-full bg-[#1C1C1E] px-6 py-5 rounded-[1.5rem] border border-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder:text-white/10 text-lg"
                value={newTask.title}
                onChange={e => setNewTask({ ...newTask, title: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Description</label>
              <textarea
                placeholder="Enter task description"
                className="w-full bg-[#1C1C1E] px-6 py-5 rounded-[1.5rem] border border-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all h-32 resize-none text-white placeholder:text-white/10"
                value={newTask.description}
                onChange={e => setNewTask({ ...newTask, description: e.target.value })}
              />
            </div>

            <div className="flex gap-4">
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Due date</label>
                <div className="relative">
                  <input
                    type="date"
                    className="w-full bg-[#1C1C1E] px-6 py-5 rounded-[1.5rem] border border-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder:text-white/10 [color-scheme:dark]"
                    value={newTask.due_date}
                    onChange={e => setNewTask({ ...newTask, due_date: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Estimate task</label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="3h"
                    className="w-full bg-[#1C1C1E] px-6 py-5 rounded-[1.5rem] border border-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all text-white placeholder:text-white/10"
                    value={newTask.estimate}
                    onChange={e => setNewTask({ ...newTask, estimate: e.target.value })}
                  />
                  <Clock className="absolute right-6 top-1/2 -translate-y-1/2 w-5 h-5 text-white/20" />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Priority</label>
              <div className="flex p-1.5 bg-[#1C1C1E] rounded-[1.5rem] border border-white/5">
                {(['low', 'medium', 'high'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setNewTask({ ...newTask, priority: p })}
                    className={cn(
                      "flex-1 py-3.5 rounded-2xl text-xs font-bold capitalize transition-all",
                      newTask.priority === p ? "bg-[#B4D4FF] text-black shadow-lg" : "text-white/40 hover:text-white/60"
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Members</label>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 mb-2">
                  {newTask.assignedTo && (
                    <div className="flex items-center gap-2 bg-white/10 px-4 py-2 rounded-full border border-white/5">
                      <div className="w-5 h-5 rounded-full overflow-hidden">
                        {newTask.assignedTo.avatar_url ? (
                          <img src={newTask.assignedTo.avatar_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <UserIcon className="w-full h-full p-1 text-white/40" />
                        )}
                      </div>
                      <span className="text-xs font-bold">{newTask.assignedTo.name}</span>
                      <button type="button" onClick={() => setNewTask({...newTask, assignedTo: null})} className="text-white/40 hover:text-white">
                        <Plus className="w-3 h-3 rotate-45" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 max-h-48 overflow-y-auto pr-2 scrollbar-hide">
                  {allUsers.map(u => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setNewTask({ ...newTask, assignedTo: u })}
                      className={cn(
                        "flex items-center gap-3 p-3 rounded-2xl border transition-all",
                        newTask.assignedTo?.id === u.id 
                          ? "bg-indigo-500/10 border-indigo-500/30" 
                          : "bg-white/5 border-white/5 hover:border-white/10"
                      )}
                    >
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-white/5">
                        {u.avatar_url ? (
                          <img src={u.avatar_url} alt={u.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <UserIcon className="w-4 h-4 text-white/20" />
                          </div>
                        )}
                      </div>
                      <span className="text-xs font-bold text-white/60 truncate">{u.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Profile Modal */}
      <Modal isOpen={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} title="Profile" onDone={() => {
        const form = document.getElementById('profile-form') as HTMLFormElement;
        form?.requestSubmit();
      }}>
        <form id="profile-form" onSubmit={updateProfileName} className="space-y-8">
          <div className="flex flex-col items-center gap-4 mb-4">
            <div className="w-24 h-24 rounded-[2.5rem] overflow-hidden border-4 border-white/5">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={profile.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                  <UserIcon className="w-10 h-10 text-white/20" />
                </div>
              )}
            </div>
            <p className="text-xs font-bold text-white/40 uppercase tracking-widest">{profile?.email}</p>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3 ml-1">Display Name</label>
            <input
              type="text"
              required
              placeholder="Your name"
              className="w-full bg-[#1C1C1E] px-6 py-5 rounded-[1.5rem] border border-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all text-white"
              value={editingName}
              onChange={e => setEditingName(e.target.value)}
            />
          </div>
          <Button onClick={handleLogout} variant="danger" className="w-full py-5 rounded-[1.5rem] font-black uppercase tracking-widest text-xs">Log Out</Button>
        </form>
      </Modal>

      {/* Assign Modal */}
      <Modal isOpen={isAssignModalOpen} onClose={() => setIsAssignModalOpen(false)} title="Assign Task">
        <div className="space-y-4">
          <p className="text-xs font-bold text-white/40 uppercase tracking-widest mb-4">Household Members</p>
          <div className="max-h-80 overflow-y-auto space-y-3 pr-2 scrollbar-hide">
            {allUsers.map(u => (
              <button
                key={u.id}
                onClick={() => {
                  if (selectedTaskForAssign) {
                    const task = tasks.find(t => t.id === selectedTaskForAssign);
                    if (task) assignTask(selectedTaskForAssign, task.title, u);
                  }
                }}
                className="w-full flex items-center gap-4 p-4 rounded-[2rem] bg-slate-900/30 border border-white/5 hover:border-indigo-500/30 hover:bg-indigo-500/5 transition-all text-left group"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/5 overflow-hidden flex-shrink-0">
                  {u.avatar_url ? (
                    <img src={u.avatar_url} alt={u.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <UserIcon className="w-6 h-6 text-white/20" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-white truncate">{u.name}{u.id === user.uid && " (You)"}</p>
                  <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest truncate">{u.email}</p>
                </div>
                <ChevronRight className="w-5 h-5 text-white/20 group-hover:text-indigo-400 transition-colors" />
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}

const TaskCard = ({ 
  task, 
  onAction, 
  onSecondaryAction,
  actionLabel, 
  actionIcon, 
  secondaryActionLabel,
  secondaryActionIcon,
  isDone,
  actionDisabled,
  variant = 'dark'
}: { 
  task: Task; 
  onAction: () => void | Promise<void>; 
  onSecondaryAction?: () => void | Promise<void>;
  actionLabel: string; 
  actionIcon: React.ReactNode;
  secondaryActionLabel?: string;
  secondaryActionIcon?: React.ReactNode;
  isDone?: boolean;
  key?: React.Key;
  actionDisabled?: boolean;
  variant?: 'light' | 'dark';
}) => {
  const isLight = variant === 'light';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className={cn(
        "group relative rounded-[2.5rem] p-8 transition-all flex flex-col h-full",
        isLight ? "bg-[#B4D4FF] text-black" : "bg-[#1C1C1E] text-white",
        isDone && "opacity-40 grayscale-[0.8]"
      )}
    >
      <div className="flex-1">
        <div className="flex justify-between items-start mb-4">
          <div className={cn(
            "px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.2em]",
            isLight ? "bg-black/10" : "bg-white/10"
          )}>
            {task.priority || 'Medium'}
          </div>
          <button className={cn(
            "p-2 rounded-full transition-colors",
            isLight ? "hover:bg-black/5" : "hover:bg-white/5"
          )}>
            <Plus className="w-4 h-4 rotate-45" />
          </button>
        </div>

        <h4 className={cn(
          "text-2xl font-bold leading-tight tracking-tight mb-2",
          isDone && "line-through opacity-50"
        )}>
          {task.title}
        </h4>

        <div className="flex items-center gap-2 mb-8 text-white/20">
          <Calendar className="w-3 h-3" />
          <span className="text-[10px] font-bold">
            {task.due_date ? formatDate(task.due_date) : formatDate(task.created_at)}
          </span>
          {task.estimate && (
            <>
              <span className="mx-1">•</span>
              <Clock className="w-3 h-3" />
              <span className="text-[10px] font-bold">{task.estimate}</span>
            </>
          )}
        </div>
        
        <div className="flex items-center justify-between mt-auto">
          <div className="flex items-center gap-3">
            <div className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center overflow-hidden",
              isLight ? "bg-black/5" : "bg-white/5"
            )}>
              <UserIcon className="w-4 h-4 opacity-40" />
            </div>
            <div className="flex flex-col">
              <span className={cn("text-[10px] font-black uppercase tracking-widest", isLight ? "text-black/40" : "text-white/40")}>
                {task.claimed_name ? task.claimed_name : task.creator_name}
              </span>
            </div>
          </div>
          
          <div className="flex items-center gap-4 text-white/20">
            <div className="flex items-center gap-1">
              <MessageSquare className="w-3 h-3" />
              <span className="text-[10px] font-bold">4</span>
            </div>
            <div className="flex items-center gap-1">
              <Paperclip className="w-3 h-3" />
              <span className="text-[10px] font-bold">16</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2 mt-8">
        <Button 
          onClick={onAction} 
          variant={isLight ? 'primary' : 'outline'} 
          disabled={actionDisabled}
          className={cn(
            "flex-1 gap-2 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px]",
            isLight ? "bg-black text-white hover:bg-black/80" : "bg-white/5 border-white/10 hover:bg-white/10",
            actionDisabled && "opacity-30 grayscale cursor-not-allowed"
          )}
        >
          {actionIcon}
          {actionLabel}
        </Button>
        {onSecondaryAction && (
          <Button 
            onClick={onSecondaryAction} 
            variant="ghost" 
            className={cn(
              "px-4 rounded-2xl flex gap-2",
              isLight ? "text-black/40 hover:bg-black/5" : "text-white/40 hover:bg-white/5"
            )}
          >
            {secondaryActionIcon}
          </Button>
        )}
      </div>
    </motion.div>
  );
};
