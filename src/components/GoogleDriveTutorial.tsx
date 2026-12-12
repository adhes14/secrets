import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';

export const GOOGLE_CLOUD_CONSOLE_URL = 'https://console.cloud.google.com/';
export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

function renderRich(template: string, nodes: Record<string, React.ReactNode>): React.ReactNode {
  const parts = template.split(/(\{[a-zA-Z0-9_]+\})/g);
  return parts.map((part, idx) => {
    const match = /^\{([a-zA-Z0-9_]+)\}$/.exec(part);
    if (match && match[1] in nodes) {
      return <React.Fragment key={idx}>{nodes[match[1]]}</React.Fragment>;
    }
    return part;
  });
}

export interface GoogleDriveTutorialProps {
  connectButtonLabel?: string;
  onGoToInput?: () => void;
}

const TOTAL_STEPS = 7;

export const GoogleDriveTutorial: React.FC<GoogleDriveTutorialProps> = ({
  connectButtonLabel,
  onGoToInput,
}) => {
  const { copySecret } = useVault();
  const { t } = useI18n();

  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [copiedField, setCopiedField] = useState<'scope' | 'origin' | null>(null);
  const [openFaq, setOpenFaq] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'http://localhost:5173';

  const completedCount = Object.values(completedSteps).filter(Boolean).length;
  const progressPercent = Math.round((completedCount / TOTAL_STEPS) * 100);
  const effectiveConnectLabel = connectButtonLabel ?? t('sync.connectDrive');

  const toggleStep = (stepNumber: number) => {
    setCompletedSteps((prev) => ({
      ...prev,
      [stepNumber]: !prev[stepNumber],
    }));
  };

  const handleCopy = async (field: 'scope' | 'origin', value: string, label: string) => {
    await copySecret(value, label, false);
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 2000);
  };

  const faqs = [
    { q: t('driveGuide.faq1Q'), a: t('driveGuide.faq1A') },
    { q: t('driveGuide.faq2Q'), a: t('driveGuide.faq2A') },
    { q: t('driveGuide.faq3Q'), a: t('driveGuide.faq3A') },
    { q: t('driveGuide.faq4Q'), a: t('driveGuide.faq4A') },
  ];

  return (
    <div className="tutorial-shell" id="google-drive-tutorial">
      <div className="tutorial-hero">
        <div className="tutorial-hero-top">
          <div>
            <h3 className="tutorial-hero-title">{t('driveGuide.heroTitle')}</h3>
            <p className="tutorial-hero-body">{t('driveGuide.heroBody')}</p>
          </div>
          <a
            href={GOOGLE_CLOUD_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-sm tutorial-console-link"
          >
            {t('driveGuide.openConsoleBtn')}
            <ExternalLink size={13} />
          </a>
        </div>

        <div className="tutorial-badges">
          <span className="badge badge-success">
            <Sparkles size={11} />
            {t('driveGuide.badgeFree')}
          </span>
          <span className="badge badge-accent">
            <Clock size={11} />
            {t('driveGuide.badgeTime')}
          </span>
          <span className="badge badge-neutral">
            <Check size={11} />
            {t('driveGuide.badgeOnce')}
          </span>
          <span className="badge badge-neutral">
            <Lock size={11} />
            {t('driveGuide.badgePrivacy')}
          </span>
        </div>
      </div>

      <div className="tutorial-progress">
        <div className="tutorial-progress-meta">
          <span>
            {completedCount === TOTAL_STEPS
              ? t('driveGuide.progressAllDone')
              : t('driveGuide.progressLabel', { done: completedCount, total: TOTAL_STEPS })}
          </span>
          <span className="mono">{progressPercent}%</span>
        </div>
        <div className="tutorial-progress-track" aria-hidden="true">
          <div className="tutorial-progress-fill" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <ol className="tutorial-steps">
        {/* Step 1 */}
        <li className={`tutorial-step ${completedSteps[1] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[1] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[1])}
              aria-label={t('driveGuide.markStepAria', { step: 1 })}
              onClick={() => toggleStep(1)}
            >
              {completedSteps[1] ? <Check size={14} /> : '1'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step1Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step1Body'), {
                console: (
                  <a href={GOOGLE_CLOUD_CONSOLE_URL} target="_blank" rel="noopener noreferrer">
                    {t('driveGuide.step1Console')}
                  </a>
                ),
                newProject: <strong>{t('driveGuide.step1NewProject')}</strong>,
                example: <code>Secrets Vault</code>,
                create: <strong>{t('driveGuide.step1Create')}</strong>,
              })}
            </p>
            <div className="tutorial-tip">
              <ShieldCheck size={15} style={{ color: 'var(--success)', flexShrink: 0, marginTop: 1 }} />
              <span>{t('driveGuide.step1Tip')}</span>
            </div>
          </div>
        </li>

        {/* Step 2 */}
        <li className={`tutorial-step ${completedSteps[2] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[2] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[2])}
              aria-label={t('driveGuide.markStepAria', { step: 2 })}
              onClick={() => toggleStep(2)}
            >
              {completedSteps[2] ? <Check size={14} /> : '2'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step2Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step2Body'), {
                path: <em>{t('driveGuide.step2Path')}</em>,
                api: <strong>{t('driveGuide.step2Api')}</strong>,
                enable: <strong>{t('driveGuide.step2Enable')}</strong>,
              })}
            </p>
          </div>
        </li>

        {/* Step 3 */}
        <li className={`tutorial-step ${completedSteps[3] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[3] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[3])}
              aria-label={t('driveGuide.markStepAria', { step: 3 })}
              onClick={() => toggleStep(3)}
            >
              {completedSteps[3] ? <Check size={14} /> : '3'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step3Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step3Body'), {
                path: <em>{t('driveGuide.step3Path')}</em>,
                altPath: <em>{t('driveGuide.step3AltPath')}</em>,
                start: <strong>{t('driveGuide.step3Start')}</strong>,
                appName: <code>Secrets</code>,
                external: <strong>{t('driveGuide.step3External')}</strong>,
              })}
            </p>
          </div>
        </li>

        {/* Step 4 */}
        <li className={`tutorial-step ${completedSteps[4] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[4] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[4])}
              aria-label={t('driveGuide.markStepAria', { step: 4 })}
              onClick={() => toggleStep(4)}
            >
              {completedSteps[4] ? <Check size={14} /> : '4'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step4Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step4Body'), {
                section: <em>{t('driveGuide.step4Section')}</em>,
                action: <strong>{t('driveGuide.step4Action')}</strong>,
                manual: <em>{t('driveGuide.step4Manual')}</em>,
              })}
            </p>
            <div className="tutorial-copy-box">
              <code className="mono tutorial-copy-value">{DRIVE_APPDATA_SCOPE}</code>
              <button
                type="button"
                id="tutorial-copy-scope-btn"
                className="btn btn-sm"
                onClick={() =>
                  void handleCopy('scope', DRIVE_APPDATA_SCOPE, t('driveGuide.copyScopeLabel'))
                }
              >
                {copiedField === 'scope' ? <Check size={13} /> : <Copy size={13} />}
                {copiedField === 'scope' ? t('driveGuide.copiedBtn') : t('driveGuide.copyBtn')}
              </button>
            </div>
            <div className="tutorial-tip">
              <Lock size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 1 }} />
              <span>{t('driveGuide.step4Tip')}</span>
            </div>
          </div>
        </li>

        {/* Step 5 */}
        <li className={`tutorial-step ${completedSteps[5] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[5] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[5])}
              aria-label={t('driveGuide.markStepAria', { step: 5 })}
              onClick={() => toggleStep(5)}
            >
              {completedSteps[5] ? <Check size={14} /> : '5'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step5Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step5Body'), {
                section: <em>{t('driveGuide.step5Section')}</em>,
                testing: <strong>{t('driveGuide.step5Testing')}</strong>,
                testUsers: <em>{t('driveGuide.step5TestUsers')}</em>,
                addUsers: <strong>{t('driveGuide.step5AddUsers')}</strong>,
              })}
            </p>
            <div className="tutorial-tip tutorial-tip-warning">
              <AlertTriangle size={15} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
              <span>{t('driveGuide.step5Tip')}</span>
            </div>
          </div>
        </li>

        {/* Step 6 */}
        <li className={`tutorial-step ${completedSteps[6] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[6] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[6])}
              aria-label={t('driveGuide.markStepAria', { step: 6 })}
              onClick={() => toggleStep(6)}
            >
              {completedSteps[6] ? <Check size={14} /> : '6'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step6Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step6Body'), {
                path: <em>{t('driveGuide.step6Path')}</em>,
                webApp: <strong>{t('driveGuide.step6WebApp')}</strong>,
                name: <code>Secrets Web</code>,
                origins: <strong>{t('driveGuide.step6Origins')}</strong>,
                addUri: <strong>{t('driveGuide.step6AddUri')}</strong>,
              })}
            </p>
            <div className="tutorial-copy-box">
              <code className="mono tutorial-copy-value" data-testid="tutorial-current-origin">
                {currentOrigin}
              </code>
              <button
                type="button"
                id="tutorial-copy-origin-btn"
                className="btn btn-sm"
                onClick={() =>
                  void handleCopy('origin', currentOrigin, t('driveGuide.copyOriginLabel'))
                }
              >
                {copiedField === 'origin' ? <Check size={13} /> : <Copy size={13} />}
                {copiedField === 'origin' ? t('driveGuide.copiedBtn') : t('driveGuide.copyBtn')}
              </button>
            </div>
            <div className="tutorial-tip tutorial-tip-warning">
              <AlertTriangle size={15} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
              <span>
                {renderRich(t('driveGuide.step6OriginWarning'), {
                  local: <code>http://localhost:5173</code>,
                })}
              </span>
            </div>
          </div>
        </li>

        {/* Step 7 */}
        <li className={`tutorial-step ${completedSteps[7] ? 'completed' : ''}`}>
          <div className="tutorial-step-header">
            <button
              type="button"
              className={`tutorial-step-check ${completedSteps[7] ? 'checked' : ''}`}
              aria-pressed={Boolean(completedSteps[7])}
              aria-label={t('driveGuide.markStepAria', { step: 7 })}
              onClick={() => toggleStep(7)}
            >
              {completedSteps[7] ? <Check size={14} /> : '7'}
            </button>
            <h4 className="tutorial-step-title">{t('driveGuide.step7Title')}</h4>
          </div>
          <div className="tutorial-step-body">
            <p>
              {renderRich(t('driveGuide.step7Body'), {
                clientId: <strong>{t('driveGuide.step7ClientId')}</strong>,
                suffix: <code>.apps.googleusercontent.com</code>,
                connectBtn: <strong>{effectiveConnectLabel}</strong>,
              })}
            </p>
            <div className="tutorial-tip">
              <ShieldCheck size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 1 }} />
              <span>{t('driveGuide.step7Tip')}</span>
            </div>
            {onGoToInput && (
              <div>
                <button
                  type="button"
                  id="tutorial-go-to-input-btn"
                  className="btn btn-primary btn-sm"
                  onClick={onGoToInput}
                >
                  {t('driveGuide.goToInputBtn')}
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        </li>
      </ol>

      <div className="tutorial-faq">
        <button
          type="button"
          id="tutorial-faq-toggle-btn"
          className="btn btn-ghost tutorial-faq-toggle"
          onClick={() => setOpenFaq((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <HelpCircle size={15} />
            {t('driveGuide.faqTitle')}
          </span>
          {openFaq ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {openFaq && (
          <div className="tutorial-faq-list">
            {faqs.map((item) => (
              <div key={item.q} className="tutorial-faq-item">
                <div className="tutorial-faq-q">{item.q}</div>
                <div className="tutorial-faq-a">{item.a}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
