/**
 * ═══════════════════════════════════════════════
 *  LR-INTERVIEWS-PUBLIC.JS — Interviews Archive Page
 *  Jewel Literary Magazine (JMS Website)
 * ═══════════════════════════════════════════════
 *
 *  Loads published interviews from Supabase `lr_interviews` and renders:
 *  - Featured Interview Spotlight
 *  - Series Filter (The Art of Fiction, Poetry, Nonfiction, etc.)
 *  - Live Search (interviewee, interviewer, series, topic)
 *  - Latest Grid view & Paris Review-style A-Z Alphabetical Index
 */

'use strict';

const INTERVIEWS_PER_PAGE = 9;

let allPublishedInterviews = [];
let filteredInterviews     = [];
let activeSeriesFilter     = 'all';
let activeSearchQuery      = '';
let activeViewMode         = 'latest'; // 'latest' | 'az'
let activeAlphaLetter      = 'all';
let visibleCount           = INTERVIEWS_PER_PAGE;

document.addEventListener('DOMContentLoaded', async () => {
    bindInterviewArchiveControls();
    await loadPublicInterviews();
});

function bindInterviewArchiveControls() {
    // Series filter pills
    const pillsWrap = document.getElementById('lr-int-series-pills');
    if (pillsWrap) {
        pillsWrap.addEventListener('click', (e) => {
            const btn = e.target.closest('.lr-int-filter-pill');
            if (!btn) return;
            pillsWrap.querySelectorAll('.lr-int-filter-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeSeriesFilter = btn.dataset.series || 'all';
            visibleCount = INTERVIEWS_PER_PAGE;
            applyInterviewFilters();
        });
    }

    // Search input
    const searchInput = document.getElementById('lr-int-search');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            activeSearchQuery = (e.target.value || '').trim().toLowerCase();
            visibleCount = INTERVIEWS_PER_PAGE;
            applyInterviewFilters();
        });
    }

    // View mode toggle
    const viewLatestBtn = document.getElementById('lr-int-view-latest');
    const viewAzBtn     = document.getElementById('lr-int-view-az');
    [viewLatestBtn, viewAzBtn].forEach(btn => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            activeViewMode = btn.dataset.view || 'latest';
            activeAlphaLetter = 'all';
            viewLatestBtn?.classList.toggle('active', activeViewMode === 'latest');
            viewAzBtn?.classList.toggle('active', activeViewMode === 'az');
            renderInterviewsView();
        });
    });

    // Load more button
    const loadMoreBtn = document.getElementById('lr-int-load-more-btn');
    if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', () => {
            visibleCount += INTERVIEWS_PER_PAGE;
            renderInterviewsView();
        });
    }
}

async function loadPublicInterviews() {
    const featuredEl  = document.getElementById('lr-interview-featured');
    const containerEl = document.getElementById('lr-interviews-container');

    if (containerEl) {
        containerEl.innerHTML = renderInterviewSkeletons(3);
    }

    try {
        const { data, error } = await supabaseClient
            .from('lr_interviews')
            .select('*')
            .eq('status', 'published')
            .order('published_at', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false });

        if (error) throw error;
        allPublishedInterviews = data || [];
    } catch (err) {
        console.warn('[LR Interviews] Load warning:', err.message);
        allPublishedInterviews = [];
    }

    renderFeaturedSpotlight(featuredEl, allPublishedInterviews);
    applyInterviewFilters();
}

function applyInterviewFilters() {
    filteredInterviews = allPublishedInterviews.filter(item => {
        const matchesSeries = activeSeriesFilter === 'all' ||
            (item.series || '').toLowerCase() === activeSeriesFilter.toLowerCase();

        if (!matchesSeries) return false;
        if (!activeSearchQuery) return true;

        const haystack = [
            item.interviewee_name,
            item.title,
            item.interviewer_name,
            item.series,
            item.issue_label,
            item.introduction,
            item.pull_quote
        ].filter(Boolean).join(' ').toLowerCase();

        return haystack.includes(activeSearchQuery);
    });

    renderInterviewsView();
}

function getInterviewCoverUrl(item) {
    if (!item || item.cover_display === 'placeholder') return null;
    return item.cover_image || null;
}

function renderAuthorAvatarHtml(item, interviewee, initials, size = 22) {
    const showPhoto = item.author_display === 'photo' && item.author_image;
    if (showPhoto) {
        return `<img src="${escInt(item.author_image)}" alt="${escInt(interviewee)}" style="width:${size}px; height:${size}px; border-radius:50%; object-fit:cover; vertical-align:middle;">`;
    }
    return `<span style="display:inline-flex; align-items:center; justify-content:center; width:${size}px; height:${size}px; border-radius:50%; background:var(--accent-orange, #f97316); color:#fff; font-size:${Math.max(9, Math.floor(size * 0.44))}px; font-weight:700; vertical-align:middle; flex-shrink:0;">${escInt(initials)}</span>`;
}

function renderFeaturedSpotlight(container, interviews) {
    if (!container) return;
    if (!interviews.length) {
        container.innerHTML = renderFeaturedInterviewEmpty();
        return;
    }

    const featured    = interviews.find(i => i.featured) || interviews[0];
    const interviewee = featured.interviewee_name || featured.title || 'Featured Writer';
    const hasHeadline = featured.title && featured.title.trim().toLowerCase() !== interviewee.trim().toLowerCase();
    const seriesLabel = formatInterviewSeries(featured.series, featured.interview_number);
    const quoteText   = featured.pull_quote || autoExcerptInt(featured.introduction || featured.transcript, 210);
    const dateStr     = fmtInterviewDate(featured.interview_date || featured.published_at || featured.created_at);
    const initials    = getIntInitials(interviewee);
    const coverUrl    = getInterviewCoverUrl(featured);
    const avatarHtml  = renderAuthorAvatarHtml(featured, interviewee, initials, 24);

    const leftMedia = coverUrl
        ? `<img src="${escInt(coverUrl)}" alt="${escInt(interviewee)}">`
        : `<div class="lr-int-card-monogram" style="min-height:360px;">
               <div class="lr-int-card-monogram-circle" style="width:94px; height:94px; font-size:2rem;">${escInt(initials)}</div>
               <span style="font-size:0.82rem; letter-spacing:1.5px; text-transform:uppercase; color:rgba(255,255,255,0.72);">${escInt(featured.series || 'Interview')}</span>
           </div>`;

    container.innerHTML = `
    <div class="lr-int-featured-card">
        <div class="row g-0">
            <div class="col-lg-5">
                <div class="lr-int-featured-media">
                    ${leftMedia}
                    <div class="lr-int-featured-overlay"></div>
                    <div class="lr-int-featured-badges">
                        <span class="lr-int-series-badge"><i class="fas fa-star"></i> Featured Interview</span>
                    </div>
                </div>
            </div>
            <div class="col-lg-7">
                <div class="lr-int-featured-body">
                    <div class="lr-int-featured-kicker">${escInt(seriesLabel)}${featured.issue_label ? ' &bull; ' + escInt(featured.issue_label) : ''}</div>
                    <h2 class="lr-int-featured-title">${escInt(interviewee)}</h2>
                    ${hasHeadline ? `<p class="mb-3" style="color:rgba(255,255,255,0.85); font-size:1.05rem;">${escInt(featured.title)}</p>` : ''}
                    <div class="lr-int-featured-meta">
                        <span class="d-inline-flex align-items-center gap-2 text-white">${avatarHtml} ${escInt(interviewee)}</span>
                        ${featured.interviewer_name ? `<span><i class="fas fa-comments"></i> Interviewed by ${escInt(featured.interviewer_name)}</span>` : ''}
                        ${dateStr ? `<span><i class="fas fa-calendar-alt"></i> ${escInt(dateStr)}</span>` : ''}
                    </div>
                    ${quoteText ? `<p class="lr-int-featured-quote">&ldquo;${escInt(quoteText)}&rdquo;</p>` : ''}
                    <div>
                        <a href="lr-interview.html?id=${featured.id}" class="btn-primary-jms d-inline-flex align-items-center gap-2 text-decoration-none">
                            Read Interview <i class="fas fa-arrow-right"></i>
                        </a>
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

function renderFeaturedInterviewEmpty() {
    return `
    <div class="lr-int-featured-card">
        <div class="row g-0">
            <div class="col-lg-5">
                <div class="lr-int-featured-media">
                    <div class="lr-int-card-monogram" style="min-height:320px;">
                        <div class="lr-int-card-monogram-circle" style="width:90px; height:90px; font-size:2rem;">
                            <i class="fas fa-feather-alt"></i>
                        </div>
                        <span style="font-size:0.82rem; letter-spacing:1.5px; text-transform:uppercase; color:rgba(255,255,255,0.72);">Inaugural Series</span>
                    </div>
                    <div class="lr-int-featured-overlay"></div>
                    <div class="lr-int-featured-badges">
                        <span class="lr-int-series-badge"><i class="fas fa-star"></i> Featured Interview</span>
                    </div>
                </div>
            </div>
            <div class="col-lg-7">
                <div class="lr-int-featured-body">
                    <div class="lr-int-featured-kicker">The Art of Fiction &amp; Craft</div>
                    <h2 class="lr-int-featured-title">Conversations Coming Soon</h2>
                    <p style="color:rgba(255,255,255,0.80); line-height:1.8; margin-bottom:26px;">
                        Our editorial desk is preparing our first published interviews with writers, poets, and storytellers. Check back soon to read our inaugural conversations.
                    </p>
                    <div>
                        <a href="literary-review.html" class="btn-primary-jms d-inline-flex align-items-center gap-2 text-decoration-none">
                            Explore Magazine Archive <i class="fas fa-arrow-right"></i>
                        </a>
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

function renderInterviewsView() {
    const container   = document.getElementById('lr-interviews-container');
    const alphaBar    = document.getElementById('lr-int-alpha-bar');
    const loadMoreBtn = document.getElementById('lr-int-load-more-btn');
    if (!container) return;

    updateCountLabel(filteredInterviews.length);

    if (!filteredInterviews.length) {
        if (alphaBar) alphaBar.classList.add('d-none');
        if (loadMoreBtn) loadMoreBtn.style.display = 'none';
        container.innerHTML = renderEmptyInterviewsState(activeSeriesFilter !== 'all' || activeSearchQuery !== '');
        return;
    }

    if (activeViewMode === 'az') {
        if (loadMoreBtn) loadMoreBtn.style.display = 'none';
        renderAlphabeticalIndex(container, alphaBar, filteredInterviews);
    } else {
        if (alphaBar) alphaBar.classList.add('d-none');
        const slice = filteredInterviews.slice(0, visibleCount);
        container.innerHTML = slice.map(item => renderInterviewCard(item)).join('');
        if (loadMoreBtn) {
            loadMoreBtn.style.display = visibleCount < filteredInterviews.length ? 'inline-flex' : 'none';
        }
    }
}

function renderInterviewCard(item) {
    const interviewee = item.interviewee_name || item.title || 'Writer';
    const hasHeadline = item.title && item.title.trim().toLowerCase() !== interviewee.trim().toLowerCase();
    const seriesShort = item.series || 'Interview';
    const issueLine   = [item.interview_number ? `No. ${item.interview_number}` : '', item.issue_label || ''].filter(Boolean).join(' · ');
    const excerpt     = autoExcerptInt(item.introduction || item.pull_quote || item.transcript, 145);
    const dateStr     = fmtInterviewDate(item.interview_date || item.published_at || item.created_at);
    const initials    = getIntInitials(interviewee);
    const coverUrl    = getInterviewCoverUrl(item);
    const avatarHtml  = renderAuthorAvatarHtml(item, interviewee, initials, 20);

    const headerBlock = coverUrl
        ? `<div class="lr-int-card-media">
               <img src="${escInt(coverUrl)}" alt="${escInt(interviewee)}">
               <div class="lr-int-card-tags">
                   <span class="lr-int-card-series">${escInt(seriesShort)}</span>
               </div>
           </div>`
        : `<div style="padding: 20px 24px 0; border-top: 4px solid var(--accent-orange, #f97316);">
               <span class="lr-int-card-series" style="display:inline-block;">${escInt(seriesShort)}</span>
           </div>`;

    return `
    <div class="col-lg-4 col-md-6">
        <article class="lr-int-card">
            ${headerBlock}
            <div class="lr-int-card-body"${coverUrl ? '' : ' style="padding-top:16px;"'}>
                ${issueLine ? `<div class="lr-int-card-issue">${escInt(issueLine)}</div>` : ''}
                <h3 class="lr-int-card-title">
                    <a href="lr-interview.html?id=${item.id}">${escInt(interviewee)}</a>
                </h3>
                ${hasHeadline ? `<p class="mb-2 fw-semibold" style="font-size:0.88rem; color:#334155;">${escInt(item.title)}</p>` : ''}
                <div class="lr-int-card-byline">
                    <span class="d-inline-flex align-items-center gap-1">${avatarHtml} ${escInt(interviewee)}</span>
                    ${item.interviewer_name ? `<span><i class="fas fa-comments" style="color:var(--accent-orange);"></i> By ${escInt(item.interviewer_name)}</span>` : ''}
                    ${dateStr ? `<span><i class="fas fa-calendar-alt" style="color:var(--accent-orange);"></i> ${escInt(dateStr)}</span>` : ''}
                </div>
                <p class="lr-int-card-excerpt">${escInt(excerpt)}</p>
                <a href="lr-interview.html?id=${item.id}" class="lr-card-link">
                    Read Interview <i class="fas fa-arrow-right"></i>
                </a>
            </div>
        </article>
    </div>`;
}

function renderAlphabeticalIndex(container, alphaBar, interviews) {
    const sorted = [...interviews].sort((a, b) => {
        const keyA = getSortKey(a.interviewee_name || a.title || '');
        const keyB = getSortKey(b.interviewee_name || b.title || '');
        return keyA.localeCompare(keyB);
    });

    const groups = {};
    sorted.forEach(item => {
        const name = item.interviewee_name || item.title || 'Unknown';
        const letter = getSortKey(name).charAt(0).toUpperCase();
        const bucket = /[A-Z]/.test(letter) ? letter : '#';
        if (!groups[bucket]) groups[bucket] = [];
        groups[bucket].push(item);
    });

    const availableLetters = Object.keys(groups).sort();

    if (alphaBar) {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        alphaBar.classList.remove('d-none');
        alphaBar.innerHTML = `
            <button type="button" class="lr-int-alpha-btn ${activeAlphaLetter === 'all' ? 'active' : ''}" data-letter="all" style="width:auto; padding:0 12px;">All</button>
            ${alphabet.map(l => `
                <button type="button" class="lr-int-alpha-btn ${activeAlphaLetter === l ? 'active' : ''}"
                    data-letter="${l}" ${groups[l] ? '' : 'disabled'}>${l}</button>
            `).join('')}
        `;

        alphaBar.querySelectorAll('.lr-int-alpha-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                activeAlphaLetter = btn.dataset.letter || 'all';
                renderAlphabeticalIndex(container, alphaBar, interviews);
            });
        });
    }

    const lettersToShow = activeAlphaLetter === 'all'
        ? availableLetters
        : availableLetters.filter(l => l === activeAlphaLetter);

    const html = lettersToShow.map(letter => {
        const rows = groups[letter].map(item => {
            const name = item.interviewee_name || item.title || 'Writer';
            const seriesInfo = formatInterviewSeries(item.series, item.interview_number);
            const dateStr = fmtInterviewDate(item.interview_date || item.published_at || item.created_at);

            return `
            <a href="lr-interview.html?id=${item.id}" class="lr-int-alpha-row">
                <div>
                    <div class="lr-int-alpha-name">${escInt(name)}</div>
                    <div class="lr-int-alpha-sub">
                        ${escInt(seriesInfo)}${item.interviewer_name ? ` &bull; Interviewed by ${escInt(item.interviewer_name)}` : ''}${dateStr ? ` &bull; ${escInt(dateStr)}` : ''}
                    </div>
                </div>
                <div class="d-flex align-items-center gap-2 flex-shrink-0">
                    <span class="lr-card-link" style="margin-top:0;">Read <i class="fas fa-arrow-right"></i></span>
                </div>
            </a>`;
        }).join('');

        return `
        <div class="col-12">
            <div class="lr-int-alpha-group">
                <div class="lr-int-alpha-letter">${letter}</div>
                ${rows}
            </div>
        </div>`;
    }).join('');

    container.innerHTML = html;
}

function getSortKey(name) {
    const cleaned = (name || '').trim();
    if (!cleaned) return 'Z';
    const parts = cleaned.split(/\s+/);
    return (parts[parts.length - 1] || cleaned).toLowerCase();
}

function formatInterviewSeries(series, num) {
    if (!series && !num) return 'Interview';
    if (series && num) return `${series}, No. ${num}`;
    return series || `No. ${num}`;
}

function updateCountLabel(count) {
    const el = document.getElementById('lr-int-count-label');
    if (!el) return;
    el.textContent = count === 1 ? '1 interview' : `${count} interviews`;
}

function autoExcerptInt(text, maxLen) {
    if (!text) return '';
    const stripped = String(text).replace(/<[^>]*>/g, ' ');
    const el = document.createElement('textarea');
    el.innerHTML = stripped;
    const plain = el.value.replace(/\u00a0/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
    if (plain.length <= maxLen) return plain;
    const cut = plain.lastIndexOf(' ', maxLen);
    return plain.substring(0, cut > 40 ? cut : maxLen) + '…';
}

function fmtInterviewDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function getIntInitials(name) {
    if (!name) return 'I';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function escInt(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderInterviewSkeletons(count) {
    return Array.from({ length: count }, () => `
    <div class="col-lg-4 col-md-6">
        <div class="lr-int-card" style="pointer-events:none;">
            <div class="lr-int-card-media" style="background:#e2e8f0;"></div>
            <div class="lr-int-card-body">
                <div style="height:11px;background:#e2e8f0;border-radius:6px;width:45%;margin-bottom:10px;"></div>
                <div style="height:22px;background:#e2e8f0;border-radius:6px;width:75%;margin-bottom:14px;"></div>
                <div style="height:11px;background:#e2e8f0;border-radius:6px;width:100%;margin-bottom:7px;"></div>
                <div style="height:11px;background:#e2e8f0;border-radius:6px;width:65%;"></div>
            </div>
        </div>
    </div>`).join('');
}

function renderEmptyInterviewsState(isFiltered = false) {
    if (isFiltered) {
        return `
        <div class="col-12 text-center py-5">
            <i class="fas fa-search fa-3x d-block mb-3" style="color:#cbd5e1;"></i>
            <h4 class="lr-int-serif mb-2" style="color:#475569;">No Matching Interviews</h4>
            <p class="text-muted mb-0">Try clearing your search term or selecting "All Series".</p>
        </div>`;
    }

    return `
    <div class="col-12 text-center py-5">
        <i class="fas fa-feather-alt fa-3x d-block mb-3" style="color:#cbd5e1;"></i>
        <h4 class="lr-int-serif mb-2" style="color:#475569;">No Interviews Published Yet</h4>
        <p class="text-muted mb-4">Interviews uploaded and published from the editorial dashboard will appear here.</p>
        <a href="literary-review.html" class="btn-primary-jms d-inline-flex align-items-center gap-2 text-decoration-none px-4 py-3">
            <i class="fas fa-book-open"></i> Read Literary Works
        </a>
    </div>`;
}
