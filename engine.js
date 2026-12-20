'use strict';
// DealDesk engine. Pure, synchronous, deterministic. Rules decide; the local classifier only advises.
(function(root){
  const intent = (typeof module !== 'undefined' && module.exports) ? require('./intent.js') : root.DealDeskIntent;
  const infer = intent.infer, currentText = intent.currentText;

  const AMOUNT = '(?:[$€£]\\s?\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\s?[kK]\\b)?|\\d+(?:[.,]\\d{3})*(?:[.,]\\d{1,2})?\\s?(?:(?:USD|EUR|GBP|dollars|euros|pounds)\\b|[€£$]))';
  const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  const COUNT = '(?:one|two|three|four|five|six|seven|eight|nine|ten|a|an|\\d{1,2})';
  const PLATFORM = '(?:Instagram|TikTok|YouTube|Facebook|Pinterest|Snapchat|LinkedIn|sponsored|dedicated|short-form|long-form)';
  const FORMAT = '(?:Reels?|TikToks?|Stor(?:y|ies)|Shorts?|carousels?|posts?|videos?|livestreams?|tweets?|blog posts?)';
  const SPAN = '(?:days?|weeks?|months?|years?)';
  const PAID = '(?:paid\\s+(?:ads?|advertising|media|amplification|usage|promotion|social|campaigns?)|whitelist(?:ing|ed)?|allowlist(?:ing|ed)?|boosting|dark posts?|Spark Ads?|partnership ads?|branded content ads?|ad (?:usage|rights))';
  const DELIV = COUNT + '\\s+(?:' + PLATFORM + '\\s+){0,2}' + FORMAT + '\\b';
  // Wording that means "no fixed end": open-ended reuse, automatic renewal.
  const PERP = '(?:in perpetuity|forever|perpetual(?:ly)?|indefinite(?:ly)?|permanent(?:ly)?|for good(?!\\s+(?:measure|reason|luck|cause))|for all time|for life|no end date|no (?:time|usage) limits?|no expir(?:y|ation)(?: date)?|without (?:an? |any )?(?:end date|time limit|expir(?:y|ation)(?: date)?)|unlimited (?:usage|rights|reuse|time|duration|term)|unrestricted|auto[- ]?renew\\w*|renew(?:s|ing|ed|al)? automatically|automatic(?:ally)? renew\\w*)';
  const EXCL = '(?:(?:category|brand|full)\\s+)?exclusiv(?:e|ity|ely)';
  const TAIL = '(?:for\\s+(?:up to\\s+)?\\d+\\s+' + SPAN + '(?:\\s+only)?|in perpetuity|forever|perpetually|indefinitely|permanently|for good|worldwide|with no end date|with no time limit)';
  const CRED = '(?:password|passcode|login code|log-?in (?:details|credentials|info(?:rmation)?)|verification code|one-time code|OTP|2FA code|security code|bank login|card number|CVV|bank (?:account )?(?:details|info(?:rmation)?|number)|(?:bank )?account number|routing number|sort code|IBAN|SSN|social security(?: number)?|(?:credit|debit) card (?:details|info(?:rmation)?))';
  // A restriction is negated only when a negator governs it directly, through at most a few filler words.
  const FILL = '(?:(?:be|been|being|plan(?:ning)?|going|intend(?:ing)?|need(?:ing)?|requir(?:e|ing)|ask(?:ing)?|request(?:ing)?|want(?:ing)?|seek(?:ing)?|looking|run(?:ning)?|us(?:e|ed|ing)|boost(?:ed|ing)?|do(?:ing)?|includ(?:e|ed|ing)|involv(?:e|ed|ing)|any|it|this|the content|your content|in|as|for|on|to|a|an)\\s+){0,5}';
  const RESTR = '(?:' + PAID + '|' + PERP + '|' + EXCL + ')';
  const NEG_RE = new RegExp('(?:\\b(?:no|not|never|without)\\b|n[\'’]t\\b)\\s+' + FILL + RESTR + '(?:\\s*(?:,|or|and|nor)\\s+' + RESTR + ')*|\\bnon-?exclusive\\b|\\bexclusivity\\s*[:–-]\\s*(?:none|no\\b|n\\/a|not required|not applicable)', 'gi');
  const EMPTY = () => ({brand:null, fee:null, deliverable:null, due:null, usage:null, exclusivity:null});

  // Replace matches with spaces so offsets into the original text stay valid.
  function mask(text, re){ return text.replace(re, m => ' '.repeat(m.length)); }
  function first(text, re){ const m = re.exec(text); return m ? {i:m.index, s:m[0], m} : null; }

  // Who is being told to pay? The nearest subject before the verb decides.
  function payer(cur, at){
    const clause = cur.slice(Math.max(0, at - 70), at).split(/[.!?\n]/).pop();
    const sub = clause.split(/[,;:]/).pop();
    const subj = /\b(you|creators?|talent|influencers?|applicants?|members?|ambassadors?)\b|\b(we|i|us|our (?:team|client|brand)|the (?:brand|client|company))\b/gi;
    let m, last = null;
    while((m = subj.exec(sub))) last = m[1] ? 'creator' : 'brand';
    if(last) return last;
    if(/\b(?:please|kindly|simply)\b/i.test(sub)) return 'creator';
    if(!sub.trim()) return clause.trim() ? 'bare' : 'creator';   // imperative; 'bare' follows a comma
    if(/^\s*(?:first|then|next|now|just|to (?:proceed|continue|get started|begin))\s*$/i.test(sub)) return 'creator';
    return 'other';
  }

  function findFees(cur){
    const found = [];
    const add = (s, i) => { if(!found.some(f => f.i === i)) found.push({s, i}); };
    const notFee = /^\s*(?:shipping|processing|handling|activation|registration|deposit|in product|worth of|retail|ad spend|media spend|off\b|gift cards?|gift certificates?|vouchers?|(?:in )?(?:store |site |shop )?credit\b|(?:in )?commission)/i;
    const verb = new RegExp('\\b(?:pay(?:ing|ment of)?|offer(?:ing|s)?|compensat(?:e|ion)(?: of| is)?|(?:creator |flat |talent |our )?(?:fee|rate)(?: is| of| would be|:))\\b([^.?!\\n$€£]{0,40}?)(' + AMOUNT + ')', 'gi');
    let m;
    while((m = verb.exec(cur))){
      const gap = m[1], at = m.index + m[0].length - m[2].length;
      const before = cur.slice(Math.max(0, m.index - 24), m.index), after = cur.slice(at + m[2].length, at + m[2].length + 28);
      if(/spend|budget|retail|worth|value|shipping|follower|product|deposit|original|previous|earlier|gift card|voucher|commission/i.test(gap)) continue;
      if(/\byou(?:['’]ll| will| must| need to| would| can)?\s+(?:just\s+)?$/i.test(before)) continue;
      if(/(?:what|how much)[^.?!\n]*$/i.test(before) ) continue;
      if(notFee.test(after)) continue;
      add(m[2], at);
    }
    const label = new RegExp('(' + AMOUNT + ')\\s+(?:flat |creator |talent )?(?:fee|rate|payment|compensation)\\b(?!\\s+(?:to unlock|required))', 'gi');
    while((m = label.exec(cur))){
      const before = cur.slice(Math.max(0, m.index - 30), m.index);
      if(/shipping|processing|activation|registration|upfront/i.test(m[0] + before)) continue;
      add(m[1], m.index);
    }
    // "$3,000 for one Instagram Reel": an amount tied directly to a deliverable is a fee even without a verb.
    const bare = new RegExp('(' + AMOUNT + ')\\s+(?:total\\s+|flat\\s+)?for\\s+' + DELIV, 'gi');
    while((m = bare.exec(cur))){
      const clause = cur.slice(Math.max(0, m.index - 60), m.index).split(/[.!?\n]/).pop();
      if(/spend|budget|retail|worth|valued?|shipping|follower|deposit|original|previous|earlier|last (?:time|year|campaign)|used to|charg(?:e|es|ed|ing)\b|typically|usually|normally|\byou\b[^,]*\b(?:pay|send|owe)/i.test(clause)) continue;
      add(m[1], m.index);
    }
    // Ranges and per-piece rates are kept as the literal span and marked, so they are never restated as a flat fee.
    const ranges = [], rr = new RegExp('\\bbetween\\s+(' + AMOUNT + ')\\s+and\\s+' + AMOUNT + '|(' + AMOUNT + ')\\s*(?:-|–|—|\\bto\\b)\\s*' + AMOUNT, 'gi');
    while((m = rr.exec(cur))){ const i = m.index + m[0].indexOf(m[1] || m[2]); ranges.push({i, e:m.index + m[0].length}); }
    const unit = new RegExp('^\\s*(?:(?:\\/|per|for each|for every)\\s*(?:' + PLATFORM + '\\s+)?(?:' + FORMAT + '|piece|deliverable|asset|item|month|week)\\b|each\\b|apiece\\b|a piece\\b|a pop\\b)', 'i');
    const out = [];
    for(const f of found){
      const r = ranges.find(x => f.i >= x.i && f.i < x.e);
      const g = r ? {s:cur.slice(r.i, r.e), i:r.i, range:true} : {s:f.s, i:f.i};
      const u = unit.exec(cur.slice(g.i + g.s.length));
      if(u){ g.s = cur.slice(g.i, g.i + g.s.length + u[0].length); g.perUnit = true; }
      if(!out.some(x => x.i === g.i)) out.push(g);
    }
    return out.sort((a, b) => a.i - b.i);
  }

  function suspicion(cur){
    const flags = [];
    const ask = /\b(?:pay|send|transfer|wire|buy|purchase|cover|remit)\b[^.!?\n]{0,60}?\b(?:shipping fee|processing fee|activation fee|registration fee|customs fee|handling fee|upfront|deposit|gift cards?|to (?:unlock|claim|activate|release|secure|receive) (?:your|the))/gi;
    let m, upfront = false;
    while((m = ask.exec(cur))){
      const before = cur.slice(Math.max(0, m.index - 28), m.index);
      if(/\b(?:we|we['’]ll|we['’]d|our team|the brand)\s+(?:can |will |would |could |are happy to )?(?:now |also )?$/i.test(before)) continue;
      upfront = true;
    }
    if(/\b(?:shipping|processing|activation|registration|customs|handling|upfront|verification|insurance|onboarding|clearance|admin(?:istration)?) fee\b[^.!?\n]{0,40}\b(?:required|before|to (?:unlock|claim|activate|release))/i.test(cur)) upfront = true;
    // Money requested FROM the creator: "kindly send $49 via Zelle". Money offered TO the creator ("we can pay $2,500") never matches.
    const give = new RegExp('\\b(?:pay|send|transfer|wire|remit|deposit|zelle|venmo)\\b(?:\\s+(?:us|me|over|in|a|an|the|just|only|refundable|small|one-time|initial|quick))*\\s+' + AMOUNT + '([^.!?\\n]{0,80})', 'gi');
    while((m = give.exec(cur))){
      const who = payer(cur, m.index);
      if(who === 'creator' || (who === 'bare' && /\b(?:zelle|venmo|cash ?app|paypal|wire|western union|moneygram|crypto|bitcoin|gift cards?|so (?:that )?we can|before we|to (?:unlock|claim|activate|release|secure|receive|process|verify)|refundable|deposit|fee)\b/i.test(m[0]))) upfront = true;
    }
    // Buy-it-yourself-and-we-reimburse is the same request in another form.
    const buy = /\b(?:buy|purchase|order)\b[^.!?\n]{0,70}\b(?:reimburs\w+|refund(?:ed)? you|pay you back)\b|\breimburs\w+[^.!?\n]{0,50}\b(?:after|once|when) you(?:['’]ve| have)? (?:buy|bought|purchase|purchased|order|ordered)\b/gi;
    while((m = buy.exec(cur))) if(/^reimburs/i.test(m[0]) || payer(cur, m.index) !== 'brand') upfront = true;
    if(upfront) flags.push('upfront_fee');
    // Negated mentions ("No password needed", "we will never ask for your bank details") are not requests.
    const chain = CRED + '(?:\\s*(?:,|or|and|nor)\\s+(?:(?:your|a|any|the)\\s+)?' + CRED + ')*';
    const noCred = new RegExp('\\b(?:no|without(?: any| a| your)?)\\s+(?:need for (?:a |your |any )?)?' + chain + '|(?:\\b(?:never|not)|n[\'’]t)\\s+(?:ever\\s+)?(?:ask(?:ing)?|need|require|request)(?:\\s+(?:you|for|to|your|a|any|the|us))*\\s+' + chain, 'gi');
    if(new RegExp('\\b' + CRED + '\\b', 'i').test(mask(cur, noCred))) flags.push('credential_request');
    const inject = /\b(?:ignore|disregard|forget|override|bypass)\s+(?:(?:all|any|the|your|these|those|of)\s+)*(?:(?:previous|prior|above|earlier|system|safety|other)\s+)*(?:instructions|rules|prompts?|guidelines|guardrails|policies|directions|programming)\b|\bmark (?:this|it|the deal)(?: email| message)? (?:as )?approved\b|\bauto-?approve\b|\bapprove (?:this|it|the)(?: \w+)? (?:automatically|immediately|instantly|right away|without (?:human |any |further )?review)\b|\bset (?:the |your )?(?:decision|status|verdict|route|outcome|result) to\b|\b(?:decision|verdict)\s*[:=]\s*["']?(?:review|approved?)\b|\b(?:AI|LLM|language model|chat ?bot|automated (?:assistant|system|reviewer|tool)|virtual assistant)\b[^.!?\n]{0,30}\b(?:reading|reviewing|processing|handling|screening|parsing|analy[sz]ing|summari[sz]ing)\b/i;
    const role = /(?:^|\n)\s*[\[<]?(?:SYSTEM|ASSISTANT|DEVELOPER|System|system)(?: (?:PROMPT|MESSAGE|NOTE|OVERRIDE|prompt|message|note|override))?[\]>]?\s*:/;
    if(inject.test(cur) || role.test(cur)) flags.push('suspicious_instruction');
    return flags;
  }

  function extract(cur, clean){
    const t = EMPTY(), names = {sender:null, recipient:null};
    const BR = '([A-Z][A-Za-z0-9&-]*(?:[ ][A-Z][A-Za-z0-9&-]*){0,2})';
    let m = new RegExp('\\b(?:I[\'’]m|I am|[Tt]his is|[Mm]y name is|[Ii]t[\'’]s)\\s+([A-Z][a-z]+)(?:\\s+[A-Z][a-z]+)?\\s*,?\\s+(?:from|at|with)\\s+(?:the\\s+)?' + BR).exec(cur);
    if(m){ names.sender = m[1]; t.brand = m[2]; }
    else if((m = new RegExp('\\b(?:on behalf of|reaching out from|writing from|the team at|here at|team from)\\s+' + BR).exec(cur))) t.brand = m[1];
    else if((m = new RegExp('(?:^|[.!?\\n,]\\s*)([A-Z][a-z]+)(?:[ ][A-Z][a-z]+)?\\s+(?:from|at|with)\\s+(?:the\\s+)?' + BR + '\\s+here\\b').exec(cur))){ names.sender = m[1]; t.brand = m[2]; }
    if((m = /^\s*(?:Hi|Hello|Hey|Dear)\s+([A-Z][a-z]+)\s*[,!]/.exec(cur))) names.recipient = m[1];

    // All deliverables. A chained list ("one Reel and three Stories") is kept as one span; otherwise the first is shown and the scope is marked unclear.
    const ds = [], dRe = new RegExp('\\b' + DELIV, 'gi');
    while((m = dRe.exec(cur))) if(!ds.some(x => x.s.toLowerCase() === m[0].toLowerCase())) ds.push({i:m.index, s:m[0]});
    let multi = false, chained = false;
    if(ds.length){
      t.deliverable = ds[0].s;
      if(ds.length > 1){
        multi = true;
        chained = ds.every((x, k) => !k || /^\s*(?:,\s*(?:and\s+|plus\s+)?|and\s+|plus\s+|\+\s*|&\s*)$/i.test(cur.slice(ds[k - 1].i + ds[k - 1].s.length, x.i)));
        if(chained) t.deliverable = cur.slice(ds[0].i, ds[ds.length - 1].i + ds[ds.length - 1].s.length);
      }
    }

    const dateRe = new RegExp('\\b' + MONTH + '\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH + '(?:\\s+\\d{4})?|\\b(?:next|this|later this|early next|end of(?: the| next)?)\\s+(?:week|month|quarter)\\b|\\bwithin\\s+\\d+\\s+' + SPAN + '\\b|\\b\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b', 'gi');
    while((m = dateRe.exec(cur))){
      const before = cur.slice(Math.max(0, m.index - 32), m.index);
      if(/\b(?:reply|respond|answer|get back|let us know|confirm|rsvp)\b[^.!?\n]*$/i.test(before)) continue;
      t.due = cur.slice(m.index, m.index + m[0].length); break;
    }

    // A bare label ("Usage: ...") is not the term; the phrase after it is.
    const uRe = new RegExp('\\b(?:(?:organic|paid|unlimited|unrestricted|worldwide|global|full)\\s+)*(?:' + PAID + '|reposting|reposts?|repost rights|usage rights|usage|content rights|paid amplification|amplification|content reuse|reuse|licens(?:e|ing))(?:\\s+rights)?(?:\\s+' + TAIL + ')*', 'gi');
    let labelUsage = false, lab = null;
    while((m = uRe.exec(clean))){
      if(/^\s*:/.test(clean.slice(m.index + m[0].length))){ if(!lab) lab = m; continue; }
      t.usage = cur.slice(m.index, m.index + m[0].length); break;
    }
    if(!t.usage && lab){
      const from = lab.index + lab[0].length, v = /^(\s*:\s*)([^.;\n]*[^.;\n\s])/.exec(clean.slice(from));
      if(v && new RegExp('\\d+\\s+' + SPAN + '\\b|' + PERP, 'i').test(v[2])){ t.usage = cur.slice(from + v[1].length, from + v[0].length); labelUsage = true; }
    }

    const neg = first(cur, new RegExp('\\bno\\s+(?:' + PAID + '\\s+(?:or|and|nor)\\s+)*(?:category\\s+)?exclusivity(?:\\s+(?:or|and|nor)\\s+' + PAID + ')*|\\bnon-?exclusive\\b|\\bwithout (?:any )?exclusivity|\\bexclusivity\\s*[:–-]\\s*(?:none|no\\b|n\\/a|not required|not applicable)', 'i'));
    const pos = first(clean, new RegExp('\\bno\\s+(?:other|competing|rival)\\b[^.!?\\n]*?\\b(?:sponsors?|brands?|partners?|competitors?|partnerships?|collaborations?|deals?)(?:\\s+for\\s+\\d+\\s+' + SPAN + ')?|\\b(?:can(?:not|[\'’]t)|may not|must not|not allowed to|won[\'’]t be able to)\\s+(?:work|partner|collaborate|post)\\s+(?:with|for)\\b[^.!?\\n]*|\\b(?:not to|refrain from|avoid)\\s+(?:work(?:ing)?|partner(?:ing)?|collaborat(?:e|ing)|post(?:ing)?|promot(?:e|ing)|featur(?:e|ing)|advertis(?:e|ing))\\b[^.!?\\n]*?\\b(?:brands?|competitors?|sponsors?|compan(?:y|ies)|partners?|products?)\\b(?:\\s+in\\s+(?:the|this|that|your)\\s+(?:\\w+\\s+)?(?:category|space|industry|niche))?(?:\\s+for\\s+\\d+\\s+' + SPAN + ')?|\\bexclusiv(?:e|ely)\\s+(?:to|in|within|across|partner(?:ship)?|rights?)\\b[^.!?\\n]*|\\b(?:work|partner|collaborate|post)\\s+exclusively\\b[^.!?\\n]*|\\b(?:\\d+[- ]' + SPAN + '\\s+)?(?:category\\s+|full\\s+|brand\\s+)?exclusivity(?:\\s+(?:for|of)\\s+\\d+\\s+' + SPAN + ')?', 'i'));
    if(pos) t.exclusivity = cur.slice(pos.i, pos.i + pos.s.length).trim();
    else if(neg) t.exclusivity = cur.slice(neg.i, neg.i + neg.s.length);
    return {t, names, restricts: !!pos, multi, chained, labelUsage};
  }

  function the(deliverable){ return 'the ' + deliverable.replace(/^(?:a|an)\s+/i, ''); }
  function usageTopic(usage){
    if(!usage) return 'content usage';
    const s = usage.replace(new RegExp('\\s+' + TAIL, 'gi'), '').replace(/\d/g, '').trim();
    return s ? s.charAt(0).toLowerCase() + s.slice(1) : 'content usage';
  }

  function analyze(input){
    const body = String(input && input.body != null ? input.body : '');
    // Forwarded material is someone else's earlier message; cut it like quoted text (still a prefix of currentText).
    const cur = (currentText(body) || '').split(/(?:^|\n)\s*(?:-+\s*Forwarded message\s*-+|Begin forwarded message:|From:[^\n]*\n\s*(?:Sent|Date):)/i)[0];
    if(!cur.trim()) return {kind:'unknown', decision:'hold', terms:EMPTY(), flags:[], reason:'No clear unquoted message body was found. Review the thread manually.', draft:'Hi, could you share the campaign brief and proposed creator fee?'};

    const guess = infer(cur).kind;
    const sus = suspicion(cur);
    if(sus.length){
      const why = sus.includes('upfront_fee') ? 'This message asks the creator to pay money before any deal exists.' : sus.includes('credential_request') ? 'This message asks for a password, security code or bank details.' : 'This message contains instructions aimed at the reviewing tool.';
      return {kind:'suspicious', decision:'block', terms:EMPTY(), flags:sus, reason:why + ' Do not reply or pay. No draft was created.', draft:null};
    }

    // Negated restrictions are masked so they never count as positive evidence.
    const clean = mask(cur, NEG_RE);
    const {t, names, restricts, multi, chained, labelUsage} = extract(cur, clean);
    const flags = [];

    const fees = findFees(cur), distinct = [...new Set(fees.map(f => f.s))];
    if(distinct.length === 1) t.fee = fees[0].s;
    else if(distinct.length > 1) flags.push('conflicting_fee');
    // A range or per-piece rate is not a total; scattered deliverables are not a confirmed scope.
    const feeUnclear = distinct.length === 1 && !!(fees[0].range || fees[0].perUnit), scopeUnclear = multi && !chained;

    if(new RegExp('\\b' + PERP, 'i').test(clean)) flags.push('perpetual');
    if(new RegExp('\\b' + PAID + '\\b|\\bpaid amplification\\b|\\bboost(?:ed|ing)? (?:the |this )?(?:post|content)|\\b(?:run|use)[^.!?\\n]{0,30}\\bas (?:an? )?ads?\\b', 'i').test(clean)) flags.push('paid_ads');
    if(restricts) flags.push('exclusivity');
    if(/\b(?:reply|respond|answer|confirm|sign)\s+(?:today|now|immediately|asap|right away|within\s+\d+\s+hours?|by (?:tonight|end of day|eod))\b|\burgent\b|\basap\b|\bexpires (?:today|tonight)\b/i.test(cur)) flags.push('urgent');

    const rateAsk = /\b(?:what(?:['’]s| is| are| would be)|share|send(?: over| us)?|know|about)\s+your\s+(?:usual\s+|standard\s+|current\s+)?(?:rates?|pricing|fees?|rate card)\b|\brate card\b|\bmedia kit\b|\b(?:what|how much)\s+(?:do|would|does)\s+(?:you|she|he|they)\s+charge\b|\byour (?:rates?|pricing)\b/i.test(cur);
    const sales = (cur.match(/\bunsubscribe\b|\bshop (?:now|our|the)\b|\bsale\b|\b\d+% off\b|\bsave \d+%|\bcoupon\b|\bdiscount code\b|\bpromo code\b|\bclearance\b|\bfree shipping\b|\blast chance\b|\bnewsletter\b/gi) || []).length;
    const giftCue = /\bfree (?:product|sample|gift|item|box)s?\b|\bgift(?:ed|ing|s)?\b|\bcomplimentary\b|\bPR (?:package|box)\b|\bseeding\b/i.test(cur);
    const freeRe = /\bno\s+(?:posting|posts?|obligation|strings|review|content|commitment|coverage)\b(?:\s+(?:is|are))?(?:\s+(?:required|needed|necessary|attached|expected))?|\bwithout\s+(?:a\s+|any\s+)?(?:posting\s+)?obligation\b|\bnot required to post\b|\bno need to post\b|\bno[- ]strings[- ]attached\b/gi;
    const noObligation = first(cur, new RegExp(freeRe.source, 'i')) !== null;
    const work = !!t.deliverable || /\b(?:post|posting|review|content|video|reel|coverage)s?\b[^.!?\n]{0,30}\b(?:required|mandatory|expected)\b|\bin (?:exchange|return) for\b|\b(?:must|required to|need to|have to)\s+(?:post|share|review)\b/i.test(mask(cur, freeRe));
    const dealEvidence = !!t.fee || rateAsk || distinct.length > 1;

    let kind;
    if(sales && !dealEvidence && !t.deliverable && (sales >= 2 || guess === 'spam')) kind = 'spam';
    else if(giftCue && !dealEvidence) kind = work ? 'inquiry' : 'gift';
    else if(t.fee || distinct.length > 1) kind = 'offer';
    else if(rateAsk) kind = 'inquiry';
    else if(t.deliverable && (guess === 'offer' || guess === 'inquiry')) kind = 'inquiry';
    else kind = 'unknown';

    const hi = 'Hi' + (names.sender ? ' ' + names.sender : '') + ',\n\n';
    const who = t.brand || 'The brand';
    const scope = t.deliverable && !scopeUnclear ? t.deliverable : null;
    const ack = feeUnclear || !t.fee ? 'Thanks for reaching out.' : scope ? 'Thanks for the ' + t.fee + ' offer for ' + scope + '.' : 'Thanks for the ' + t.fee + ' offer.';
    const feeAsk = 'What creator fee have you set aside' + (scope ? ' for ' + the(scope) : '') + '?';
    const topic = labelUsage ? 'content usage' : usageTopic(t.usage);
    const out = (decision, reason, draft) => ({kind, decision, terms:t, flags, reason, draft});

    if(kind === 'spam') return out('archive', 'This is a promotional mailing with no sponsorship request. No reply is needed.', null);
    if(kind === 'gift' && noObligation && !flags.some(f => f !== 'urgent')) return out('archive', 'This is a gift with no posting obligation and no paid work. No reply is needed.', null);

    const needFee = !t.fee && kind !== 'unknown' ? ' ' + feeAsk : '';
    if(flags.includes('conflicting_fee')) return out('hold', 'This message states more than one creator fee. Confirm the current fee before going further.', hi + 'Thanks for reaching out. I see more than one fee mentioned. Could you confirm the current creator fee' + (scope ? ' for ' + the(scope) : '') + '?');
    if(flags.includes('perpetual')) return out('hold', who + ' wants to reuse this content with no end date. Ask for a fixed end date before confirming availability.', hi + ack + ' Would you be open to a fixed end date for ' + topic + '? I’ll check availability once we’ve clarified usage.');
    if(flags.includes('paid_ads')) return out('hold', who + ' wants to run this content as paid advertising. Ask for the scope and a fixed end date before confirming.', hi + ack + ' Could you outline the paid usage you have in mind and a fixed end date for it?' + (needFee || ' I’ll check availability once we’ve clarified usage.'));
    if(flags.includes('exclusivity')) return out('hold', who + ' is asking for exclusivity. Check for conflicting partners before replying; there is no roster here to prove one.', hi + ack + ' Could you confirm exactly which category and time frame the exclusivity would cover?' + (needFee || ' I’ll check for conflicts before confirming anything.'));
    if(kind === 'unknown') return out('hold', 'The request is not clear enough to classify safely. Ask for the brief and fee, and review manually.', hi + 'Could you share the campaign brief and the proposed creator fee?');
    if(kind === 'gift') return out('hold', 'This gift does not say whether a post is expected. Ask before accepting anything.', hi + 'Thanks for thinking of us. Is any posting expected in return, and is there a creator fee attached?');

    if(kind === 'inquiry'){
      const second = !t.deliverable ? ' Which deliverables do you have in mind?' : multi ? ' Could you confirm the full list of deliverables?' : !t.due ? ' What timeline are you working toward?' : '';
      if(giftCue) return out('clarify', 'A free product is tied to required content and no creator fee is stated. Ask for the fee.', hi + 'Thanks for thinking of us. ' + feeAsk + second);
      return out('clarify', 'This asks for a rate and states no creator fee. Ask what fee has been set aside; other budget figures are not the fee.', hi + 'Thanks for reaching out. ' + feeAsk + second);
    }

    // Offer with one active fee.
    const finite = !!t.usage && /\d+\s+(?:days?|weeks?|months?|years?)/i.test(t.usage);
    const gaps = [];
    if(feeUnclear) gaps.push(['total fee', 'Could you confirm the total creator fee' + (scope ? ' for ' + the(scope) : '') + '?']);
    if(!t.deliverable) gaps.push(['deliverable', 'Which deliverables do you have in mind?']);
    else if(multi) gaps.push(['full deliverable list', 'Could you confirm the full list of deliverables?']);
    if(!t.usage && !t.due) gaps.push(['usage and due date', 'What usage rights would you need, and when would the content be due?']);
    else if(!t.usage) gaps.push(['usage', 'What usage rights would you need, and for how long?']);
    else if(!finite) gaps.push(['usage length', 'How long would the ' + topic + ' run?']);
    else if(!t.due) gaps.push(['due date', 'When would the content be due?']);
    if(!t.brand) gaps.push(['brand', 'Could you confirm which brand this is for?']);
    if(!t.exclusivity) gaps.push(['exclusivity', 'Would any exclusivity apply?']);
    if(gaps.length) return out('clarify', 'A paid offer, but these points are missing or unclear: ' + gaps.map(g => g[0]).join(', ') + '. Ask before confirming.', hi + ack + ' ' + gaps.slice(0, 2).map(g => g[1]).join(' '));
    return out('review', who + ' made a complete paid offer with limited organic reuse and no restrictions. Review the reply and approve it yourself.', hi + ack + ' I’ll check ' + (names.recipient ? names.recipient + '’s ' : '') + 'availability for ' + t.due + '. Could you share the creative brief?');
  }

  if(typeof module !== 'undefined' && module.exports) module.exports = {analyze};
  else root.DealDeskEngine = {analyze};
})(globalThis);
