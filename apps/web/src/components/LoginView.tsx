import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, Eye, EyeOff, Ticket } from 'lucide-react';
import { validateStrongPassword } from '@cc/core';
import { api, setStoredToken, type UserInfo, type WorkspaceSummary } from '../api';
import { BrandLogo } from './BrandLogo';
import { StrongPasswordField } from './StrongPasswordField';

interface LoginViewProps {
  onAuth: (data: { token: string; user: UserInfo; workspaces: WorkspaceSummary[] }) => void;
}

export function LoginView({ onAuth }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [demoMode, setDemoMode] = useState(false);
  const [registrationMode, setRegistrationMode] = useState<'open' | 'invite' | 'closed'>('open');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const userTouchedRef = useRef(false);

  useEffect(() => {
    let active = true;
    api
      .getPublicConfig()
      .then((cfg) => {
        if (!active) return;
        setDemoMode(Boolean(cfg.demoMode));
        setRegistrationMode(cfg.registrationMode);
        if (cfg.registrationMode === 'closed') {
          setMode('login');
        }
        if (cfg.demoMode && !userTouchedRef.current) {
          setEmail((prev) => prev || 'lin@trade-demo.example.com');
          setPassword((prev) => prev || 'demo123456');
        }
      })
      .catch(() => {
        // Default safely to non-demo mode if config fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'register') {
      if (registrationMode === 'invite' && !inviteCode.trim()) {
        setError('请填写内测邀请码');
        return;
      }
      const pwCheck = validateStrongPassword(password);
      if (!pwCheck.valid) {
        setError(pwCheck.message);
        return;
      }
    }
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({
              email,
              password,
              name,
              workspaceName,
              ...(registrationMode === 'invite' ? { inviteCode: inviteCode.trim() } : {}),
            });
      setStoredToken(res.token);
      onAuth(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : mode === 'login' ? '登录失败' : '注册失败');
    } finally {
      setLoading(false);
    }
  }

  async function quickDemo(targetEmail: string) {
    setError('');
    setLoading(true);
    try {
      const res = await api.demoSwitch(targetEmail);
      setStoredToken(res.token);
      onAuth(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换演示账号失败');
    } finally {
      setLoading(false);
    }
  }

  const canRegister = registrationMode !== 'closed';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F2F2F7] px-4 py-10">
      <div className="w-full max-w-md ios-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <BrandLogo size={44} />
          <div>
            <h1 className="flex items-baseline gap-1.5 text-lg font-semibold tracking-tight text-[#1C1C1E]">
              <span>财历</span>
              <span className="text-[15px] font-semibold text-[#007AFF]">FinCal</span>
            </h1>
            <p className="text-sm text-[#52525B] mt-0.5">财税与统计合规日历 · 防逾期双人复核台账</p>
          </div>
        </div>

        {/* Apple iOS Segmented Control */}
        {canRegister && (
          <div className="grid grid-cols-2 h-[40px] rounded-[10px] bg-[#E5E5EA]/80 p-[3px] text-sm font-medium box-border">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setShowLoginPassword(false);
              }}
              className={`h-[34px] rounded-[7px] transition cursor-pointer inline-flex items-center justify-center leading-none ${
                mode === 'login' ? 'bg-white text-[#1C1C1E] shadow-xs' : 'text-[#6E6E73]'
              }`}
            >
              账号登录
            </button>
            <button
              type="button"
              onClick={() => {
                userTouchedRef.current = true;
                setMode('register');
                setError('');
                if (email === 'lin@trade-demo.example.com') setEmail('');
                if (password === 'demo123456') setPassword('');
                setShowLoginPassword(false);
              }}
              className={`h-[34px] rounded-[7px] transition cursor-pointer inline-flex items-center justify-center leading-none ${
                mode === 'register' ? 'bg-white text-[#1C1C1E] shadow-xs' : 'text-[#6E6E73]'
              }`}
            >
              {registrationMode === 'invite' ? '邀请码注册' : '注册新空间'}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {mode === 'register' && canRegister && (
            <>
              {registrationMode === 'invite' && (
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] mb-1">
                    <Ticket className="w-3.5 h-3.5 text-[#007AFF]" />
                    <span>内测邀请码</span>
                  </label>
                  <input
                    required
                    value={inviteCode}
                    onChange={(e) => {
                      userTouchedRef.current = true;
                      setInviteCode(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="请填写管理员提供的内测邀请码"
                    autoComplete="off"
                    className="w-full h-[40px] rounded-[10px] border border-black/12 bg-white px-3 text-sm font-mono focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">你的姓名</label>
                <input
                  required
                  value={name}
                  onChange={(e) => {
                    userTouchedRef.current = true;
                    setName(e.target.value);
                  }}
                  placeholder="例如：张会计"
                  className="w-full h-[40px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">企业 / 空间名称</label>
                <input
                  value={workspaceName}
                  onChange={(e) => {
                    userTouchedRef.current = true;
                    setWorkspaceName(e.target.value);
                  }}
                  placeholder="例如：天津某某国际贸易有限公司"
                  className="w-full h-[40px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] mb-1">工作邮箱</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                userTouchedRef.current = true;
                setEmail(e.target.value);
              }}
              placeholder="name@company.example.com"
              className="w-full h-[40px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
            />
          </div>

          {mode === 'login' ? (
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">密码</label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    userTouchedRef.current = true;
                    setPassword(e.target.value);
                  }}
                  placeholder="请输入登录密码"
                  className="w-full h-[40px] rounded-[10px] border border-black/12 bg-white pl-3 pr-10 text-sm focus:border-[#007AFF] focus:outline-none"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowLoginPassword((v) => !v)}
                  aria-label={showLoginPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          ) : (
            <StrongPasswordField
              label="强密码"
              value={password}
              onChange={(val) => {
                userTouchedRef.current = true;
                setPassword(val);
                if (error) setError('');
              }}
              required
              autoComplete="new-password"
              placeholder="至少 8 位，含大小写字母、数字和特殊字符"
              allowGenerate
            />
          )}

          {error && (
            <div className="rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-xs text-[#C41E15]">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-lg btn-primary w-full">
            <Lock className="w-4 h-4" />
            {loading
              ? '处理中...'
              : mode === 'login'
                ? '登录进入日历'
                : '创建空间并开始初始化引导'}
          </button>
        </form>

        {demoMode && (
          <div className="pt-4 border-t border-black/[0.06] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#6E6E73]">
              <ShieldCheck className="w-4 h-4 text-[#248A3D]" />
              <span>演示快捷入口（天津外贸示范空间，密码 demo123456）</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemo('lin@trade-demo.example.com')}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-black/[0.08] bg-[#FAFAFC] hover:bg-[#F2F2F7] text-xs text-left transition cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-[#1C1C1E]">林会计</div>
                  <div className="text-[#8E8E93]">经办人</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#AEAEB2]" />
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemo('wang@trade-demo.example.com')}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-black/[0.08] bg-[#FAFAFC] hover:bg-[#F2F2F7] text-xs text-left transition cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-[#1C1C1E]">王经理</div>
                  <div className="text-[#8E8E93]">管理员 / 复核人</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#AEAEB2]" />
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="mt-5 max-w-md text-center text-[11px] leading-relaxed text-[#8E8E93]">
        征期、节假日顺延与汇率数据仅供参考，具体申报与缴款时限请以主管税务、统计及外汇机关最新官方公告为准。
      </p>
    </div>
  );
}
