export type Term = { phrase: string; meaning: string; similar: string[]; example: string };
export type Question = { en: string; ko: string };
export type Guide = { terms: Term[]; questions: Question[] };
export type Line = { text: string; time: number; guide: Guide; unconfirmed?: boolean };
export const empty: Guide = { terms: [], questions: [] };

const glossary: [RegExp, string, string[], string][] = [
  [/push(?:ed|ing)? back on/i, '제안이나 요구에 이의를 제기하다', ['object to', 'raise concerns about'], 'The team pushed back on the proposed changes.'],
  [/push(?:ed|ing)? (?:it |the launch )?back(?! on\b)/i, '예정된 일정을 뒤로 미루다', ['postpone', 'put off'], 'Can we push the launch back a week?'],
  [/roll(?:ed|ing)? (?:it )?out/i, '서비스나 기능을 순차적으로 출시하다', ['launch', 'release'], 'We’ll roll out the update in stages.'],
  [/iron(?:ed|ing)? (?:it |things )?out/i, '남아 있는 문제를 조율해 해결하다', ['resolve', 'sort out'], 'Let’s iron out the details before we start.'],
  [/sign(?:ed|ing)? off on/i, '검토를 마치고 최종 승인하다', ['approve', 'give the green light to'], 'Who can sign off on the budget?'],
  [/follow(?:ed|ing)? up (?:on|with)/i, '다시 연락하거나 후속 조치를 하다', ['check back', 'follow through'], 'I’ll follow up with the design team tomorrow.'],
  [/get back to/i, '확인한 뒤 다시 알려 주다', ['reply to', 'respond to'], 'Can I get back to you after lunch?'],
  [/circle back(?: to)?/i, '나중에 다시 논의하다', ['revisit', 'return to'], 'Let’s circle back to this after the demo.'],
  [/touch base(?: with)?/i, '잠깐 연락해 상황을 확인하다', ['check in', 'catch up'], 'Can we touch base before the review?'],
  [/go over|went over/i, '함께 살펴보다', ['review', 'look through'], 'Let’s go over the agenda together.'],
  [/walk (?:you|us|me) through/i, '차근차근 설명하다', ['guide you through', 'explain step by step'], 'Could you walk us through the setup?'],
  [/look(?:ed|ing)? into/i, '원인이나 상황을 조사하다', ['investigate', 'check on'], 'I’ll look into the issue this afternoon.'],
  [/bring up|brought up/i, '논의할 주제를 꺼내다', ['raise', 'mention'], 'I’d like to bring up one more point.'],
  [/figure(?:d)? out|figuring out/i, '해결 방법을 알아내다', ['work out', 'find a solution to'], 'We need to figure out why the test failed.'],
  [/work(?:ed|ing)? (?:it )?out/i, '방법을 찾거나 합의하다', ['sort out', 'resolve'], 'I’m sure we can work it out together.'],
  [/take (?:it |this )?on/i, '일이나 책임을 맡다', ['handle', 'take responsibility for'], 'Can you take on the next round of edits?'],
  [/hold off(?: on)?/i, '당분간 보류하다', ['wait', 'delay'], 'Let’s hold off on hiring until next month.'],
  [/put (?:it |this )?off/i, '나중으로 미루다', ['postpone', 'defer'], 'We can’t put this off any longer.'],
  [/move forward with/i, '계획을 실제로 진행하다', ['proceed with', 'go ahead with'], 'Can we move forward with the trial?'],
  [/come up with|came up with/i, '아이디어나 방안을 생각해 내다', ['devise', 'think of'], 'We need to come up with a simpler plan.'],
  [/run into|ran into/i, '예상치 못한 문제에 부딪히다', ['encounter', 'come up against'], 'Did you run into any issues?'],
  [/reach out to/i, '먼저 연락하다', ['contact', 'get in touch with'], 'I’ll reach out to the support team.'],
  [/wrap (?:it |this )?up/i, '마무리하다', ['finish', 'bring to a close'], 'Let’s wrap up with a quick recap.'],
  [/nail down|pin down/i, '세부 사항을 확정하다', ['finalize', 'settle on'], 'Let’s nail down a date for the review.'],
  [/kick off/i, '프로젝트나 회의를 시작하다', ['start', 'begin'], 'We’ll kick off the meeting with introductions.'],
  [/hand (?:it )?over/i, '다른 사람에게 인계하다', ['pass on', 'transfer'], 'I’ll hand over the project next week.'],
  [/on the same page/i, '서로 같은 내용으로 이해하고 있는', ['in agreement', 'aligned'], 'Let’s make sure we’re on the same page.'],
  [/on track/i, '계획대로 진행 중인', ['on schedule', 'going as planned'], 'We’re on track to finish by Friday.'],
  [/on hold/i, '진행을 잠시 멈춘 상태인', ['paused', 'on standby'], 'The project is on hold for now.'],
  [/out of scope/i, '이번 작업 범위에 포함되지 않는', ['outside our remit', 'beyond the brief'], 'That feature is out of scope for this release.'],
  [/blockers?/i, '진행을 가로막는 문제', ['obstacle', 'roadblock'], 'Is there a blocker we can remove today?'],
  [/trade-offs?/i, '한쪽을 얻기 위해 다른 쪽을 포기하는 선택', ['compromise', 'balancing act'], 'There’s a trade-off between speed and cost.'],
  [/bandwidth/i, '업무를 맡을 여력 또는 통신 대역폭', ['capacity', 'availability'], 'Do you have the bandwidth to review this?'],
  [/deliverables?/i, '제출하거나 전달해야 하는 결과물', ['work product', 'output'], 'The first deliverable is a working prototype.'],
  [/timeline/i, '전체 작업 일정', ['schedule', 'project plan'], 'Can we review the timeline together?'],
  [/deadline/i, '일을 끝내야 하는 기한', ['due date', 'time limit'], 'Can we meet the deadline?'],
  [/dependencies/i, '먼저 해결돼야 하는 선행 작업', ['prerequisites', 'required steps'], 'Let’s list the dependencies before we start.'],
  [/stakeholders?/i, '의사 결정에 관여하거나 영향을 받는 사람들', ['interested parties', 'people involved'], 'We’ll share the draft with the stakeholders.'],
  [/action items?/i, '회의 후 실행할 구체적인 일', ['next step', 'follow-up task'], 'Each action item needs an owner.'],
  [/milestones?/i, '진행 상황을 확인하는 주요 목표 지점', ['checkpoint', 'key stage'], 'Our next milestone is the first public demo.'],
];
const prompts: [RegExp, string, string][] = [
  [/push(?:ed|ing)? back on/i, 'What concerns do they have?', '어떤 점을 우려하고 있나요?'],
  [/push.*back(?! on\b)|delay|postpone|hold off/i, 'What would the new timeline look like?', '변경된 일정은 어떻게 되나요?'],
  [/sign.*off|approval|approve/i, 'Who needs to give the final approval?', '최종 승인은 누가 해야 하나요?'],
  [/roll.*out|launch|release/i, 'Are we planning a phased rollout?', '단계적으로 출시할 계획인가요?'],
  [/block|issue|problem|risk|iron.*out|run into/i, 'Which issue should we tackle first?', '어떤 문제부터 해결해야 할까요?'],
  [/budget|cost|price|spend/i, 'How much flexibility do we have in the budget?', '예산을 조정할 여지가 얼마나 있나요?'],
  [/scope|feature|priorit/i, 'Which parts are essential for the first version?', '첫 버전에 꼭 필요한 부분은 무엇인가요?'],
  [/follow up|next step|action item|reach out|circle back/i, 'Who will take the lead on the follow-up?', '후속 조치는 누가 맡을까요?'],
  [/deadline|timeline|schedule|due|by (?:next|monday|tuesday|wednesday|thursday|friday)/i, 'How firm is that deadline?', '그 마감일은 확정된 건가요?'],
  [/feedback|review|design|walk .*through/i, 'What would you like us to focus on in the review?', '검토할 때 어떤 부분을 중점적으로 볼까요?'],
  [/data|metrics|success|target|goal/i, 'How will we measure success?', '성과는 어떻게 측정할까요?'],
  [/need to|have to|should|could we|can we|let.s/i, 'What should we do next?', '다음으로 무엇을 하면 될까요?'],
];

export function quickGuide(text: string): Guide {
  const terms: Term[] = [];
  for (const [pattern, meaning, similar, example] of glossary) {
    const phrase = new RegExp('\\b(?:' + pattern.source + ')\\b', 'i').exec(text)?.[0];
    if (phrase) terms.push({ phrase, meaning, similar, example });
    if (terms.length === 3) break;
  }
  const questions = prompts.filter(([pattern]) => pattern.test(text)).slice(0, 2).map(([, en, ko]) => ({ en, ko }));
  return { terms, questions };
}

export function line(text: string, time: number): Line { return { text, time, guide: quickGuide(text) }; }
export function timestamp(time: number) {
  return [Math.floor(time / 60), time % 60].map(n => String(n).padStart(2, '0')).join(':');
}
