import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { fetchCaptchaChallenge } from '../services/authClient';

interface CaptchaFieldProps {
  onChange: (token: string, answer: string) => void;
  refreshSignal?: number;
}

export function CaptchaField({ onChange, refreshSignal = 0 }: CaptchaFieldProps) {
  const [token, setToken] = useState('');
  const [svgDataUri, setSvgDataUri] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);

  const loadNewCaptcha = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCaptchaChallenge();
      setToken(data.captchaToken);
      setSvgDataUri(data.svgDataUri);
      setAnswer('');
      onChange(data.captchaToken, '');
    } finally {
      setLoading(false);
    }
  }, [onChange]);

  useEffect(() => {
    void loadNewCaptcha();
  }, [loadNewCaptcha, refreshSignal]);

  const handleAnswerChange = (val: string) => {
    const cleaned = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setAnswer(cleaned);
    onChange(token, cleaned);
  };

  return (
    <div className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
          <ShieldCheck className="w-4 h-4 text-[#00B894] dark:text-[#2EE8C2]" />
          Verificação de segurança (CAPTCHA)
        </span>
        <button
          type="button"
          onClick={() => void loadNewCaptcha()}
          disabled={loading}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4C3F6E] dark:text-[#2EE8C2] hover:underline cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Novo código
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="rounded-xl overflow-hidden border border-[#1B1136]/15 dark:border-white/15 bg-[#F5F4EC] shrink-0 flex items-center justify-center h-[68px] w-[220px]">
          {svgDataUri ? (
            <img
              src={svgDataUri}
              alt="Código CAPTCHA"
              referrerPolicy="no-referrer"
              className="h-[68px] w-[220px] select-none pointer-events-none"
            />
          ) : (
            <span className="text-xs text-[#4C3F6E]">Carregando...</span>
          )}
        </div>

        <label className="flex-1 block space-y-1">
          <span className="text-[11px] font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
            Digite os 6 caracteres da imagem
          </span>
          <input
            type="text"
            maxLength={6}
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="EX: A7K9M2"
            value={answer}
            onChange={(e) => handleAnswerChange(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 font-mono text-sm font-bold tracking-[0.22em] text-[#1B1136] dark:text-[#F6F4EC] uppercase focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
          />
        </label>
      </div>
    </div>
  );
}

interface PasswordPairFieldsProps {
  password: string;
  confirmPassword: string;
  onPasswordChange: (val: string) => void;
  onConfirmChange: (val: string) => void;
}

export function PasswordPairFields({
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmChange,
}: PasswordPairFieldsProps) {
  const [show, setShow] = useState(false);

  const checks = [
    { label: 'Mínimo de 8 caracteres', ok: password.length >= 8 },
    { label: 'Letra maiúscula (A–Z)', ok: /[A-Z]/.test(password) },
    { label: 'Letra minúscula (a–z)', ok: /[a-z]/.test(password) },
    { label: 'Número (0–9)', ok: /[0-9]/.test(password) },
    { label: 'Caractere especial (!@#$...)', ok: /[^A-Za-z0-9]/.test(password) },
    {
      label: 'Repita exatamente a mesma senha',
      ok: password.length > 0 && password === confirmPassword,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
            Criar senha particular
          </span>
          <div className="relative">
            <input
              type={show ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder="Mín. 8 chars fortes"
              className="w-full pr-10 pl-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
              className="absolute right-2.5 top-2.5 text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
            Repetir senha (confirmação)
          </span>
          <input
            type={show ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => onConfirmChange(e.target.value)}
            placeholder="Digite a senha novamente"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
        {checks.map((c) => (
          <div
            key={c.label}
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
              c.ok
                ? 'text-[#047857] dark:text-[#2EE8C2]'
                : 'text-[#7E70A0] dark:text-[#8E82B5]'
            }`}
          >
            {c.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{c.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
