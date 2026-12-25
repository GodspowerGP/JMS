/**
 * ═══════════════════════════════════════════════
 *  LR-INTERVIEWS-ADMIN.JS — Interviews Admin Tab
 *  Jewel Literary Magazine (JMS Website)
 * ═══════════════════════════════════════════════
 *
 *  Manages literary interviews inside admin_dashboard.html:
 *  - Two-option display controls for Cover Image & Author Photo
 *    (Placeholder Text & Background vs Upload/Display Image)
 *  - Paris Review-style fields: Series, No., Issue, Interviewer,
 *    Scene-setting Introduction, Pull Quote, and Q&A Transcript (Quill)
 *  - Publish / Unpublish, Feature in Spotlight, Edit, Search, Delete
 */

'use strict';

let intEditingId       = null;
let allInterviewsAdmin = [];
let intQuillEditor     = null;
let intAdminOffset     = 0;
let intAdminTotal      = 0;
let intAdminSeq        = 0;
const INT_ADMIN_PAGE_SIZE    = 25;
const INT_ADMIN_LIST_COLUMNS = 'id, title, interviewee_name, interviewer_name, series, interview_number, interview_date, cover_image, cover_display, author_image, author_display, status, featured, published_at, created_at';

const INT_STORAGE_BUCKET = 'blog-images';

const INT_SETUP_SQL = `CREATE TABLE IF NOT EXISTS public.lr_interviews (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title             text NOT NULL,
    interviewee_name  text NOT NULL,
    interviewee_bio   text,
    interviewer_name  text,
    series            text NOT NULL DEFAULT 'The Art of Fiction',
    interview_number  integer,
    issue_label       text,
    interview_date    date,
    introduction      text,
    pull_quote        text,
    transcript        text NOT NULL,
    cover_image       text,
    cover_display     text NOT NULL DEFAULT 'placeholder',
    author_image      text,
    author_display    text NOT NULL DEFAULT 'initials',
    status            text NOT NULL DEFAULT 'draft',
    featured          boolean NOT NULL DEFAULT false,
    author_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    published_at      timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lr_interviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view published interviews" ON public.lr_interviews;
CREATE POLICY "Public can view published interviews" ON public.lr_interviews FOR SELECT USING (status = 'published');
DROP POLICY IF EXISTS "Authenticated users can view all interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can view all interviews" ON public.lr_interviews FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated users can insert interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can insert interviews" ON public.lr_interviews FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can update interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can update interviews" ON public.lr_interviews FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can delete interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can delete interviews" ON public.lr_interviews FOR DELETE TO authenticated USING (true);`;

/* ═══════════════════════════════════════════════════════════════════════════
   INIT & QUILL
═══════════════════════════════════════════════════════════════════════════ */
function initInterviewsQuill() {
    const el = document.getElementById('int-quill-editor');
    if (!el) return;

    if (!intQuillEditor) {
        intQuillEditor = new Quill('#int-quill-editor', {
            theme: 'snow',
            placeholder: 'Write or paste the Q&A interview transcript here (e.g. INTERVIEWER: ... / INTERVIEWEE: ...)...',
            modules: {
                toolbar: [
                    [{ 'header': [2, 3, false] }],
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ 'list': 'ordered' }, { 'list': 'bullet' }],
                    ['blockquote'],
                    ['link', 'image'],
                    [{ 'align': [] }],
                    ['clean']
                ]
            }
        });
    }

    if (intQuillEditor) {
        intQuillEditor.enable(true);
        if (intQuillEditor.root) {
            intQuillEditor.root.setAttribute('contenteditable', 'true');
        }
    }
}

async function uploadInterviewImage(file, folder = 'lr-interviews') {
    const ext      = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const filePath = `${folder}/${fileName}`;

    const { error: uploadError } = await supabaseClient.storage
        .from(INT_STORAGE_BUCKET)
        .upload(filePath, file, { upsert: false, contentType: file.type || undefined });

    if (uploadError) throw uploadError;

    const { data } = supabaseClient.storage.from(INT_STORAGE_BUCKET).getPublicUrl(filePath);
    return data.publicUrl;
}

/* ═══════════════════════════════════════════════════════════════════════════
   STATS & LIST
═══════════════════════════════════════════════════════════════════════════ */
async function loadInterviewsStats() {
    try {
        const [
            { count: total, error: e1 },
            { count: published },
            { count: drafts },
            { count: featured }
        ] = await Promise.all([
            supabaseClient.from('lr_interviews').select('*', { count: 'exact', head: true }),
            supabaseClient.from('lr_interviews').select('*', { count: 'exact', head: true }).eq('status', 'published'),
            supabaseClient.from('lr_interviews').select('*', { count: 'exact', head: true }).eq('status', 'draft'),
            supabaseClient.from('lr_interviews').select('*', { count: 'exact', head: true }).eq('featured', true)
        ]);

        if (e1) throw e1;

        hideSetupBanner();
        animateIntCount('int-stat-total',     total     || 0);
        animateIntCount('int-stat-published', published || 0);
        animateIntCount('int-stat-drafts',    drafts    || 0);
        animateIntCount('int-stat-featured',  featured  || 0);
    } catch (err) {
        if (isMissingTableError(err)) {
            showSetupBanner();
        }
        console.warn('[Interviews Admin] Stats warning:', err.message);
    }
}

function animateIntCount(id, target) {
    const el = document.getElementById(id);
    if (!el) return;
    let current = 0;
    const step = Math.max(1, Math.ceil(target / 25));
    const timer = setInterval(() => {
        current = Math.min(current + step, target);
        el.textContent = current;
        if (current >= target) clearInterval(timer);
    }, 40);
}

async function loadInterviewsAdmin(reset = true) {
    const list        = document.getElementById('int-list');
    const loadMoreBtn = document.getElementById('int-load-more-btn');
    const totalLabel  = document.getElementById('int-total-label');
    if (!list) return;

    const seq = ++intAdminSeq;

    if (reset) {
        intAdminOffset = 0;
        allInterviewsAdmin = [];
        list.innerHTML = `<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><p>Loading interviews…</p></div>`;
    }

    try {
        const rawQ   = (document.getElementById('int-search')?.value || '').trim();
        const safeQ  = rawQ.replace(/[,()*%]/g, ' ').replace(/\s+/g, ' ').trim();
        const series = document.getElementById('int-filter-series')?.value || 'all';

        let query = supabaseClient
            .from('lr_interviews')
            .select(INT_ADMIN_LIST_COLUMNS, { count: 'exact' });

        if (series !== 'all') {
            query = query.eq('series', series);
        }
        if (safeQ) {
            query = query.or(`interviewee_name.ilike.%${safeQ}%,title.ilike.%${safeQ}%,interviewer_name.ilike.%${safeQ}%,series.ilike.%${safeQ}%`);
        }

        query = query
            .order('created_at', { ascending: false })
            .range(intAdminOffset, intAdminOffset + INT_ADMIN_PAGE_SIZE - 1);

        const { data, count, error } = await query;
        if (error) throw error;
        if (seq !== intAdminSeq) return;

        hideSetupBanner();
        const batch = data || [];
        allInterviewsAdmin = reset ? batch : [...allInterviewsAdmin, ...batch];
        intAdminTotal = typeof count === 'number' ? count : allInterviewsAdmin.length;
        intAdminOffset += batch.length;

        if (totalLabel) {
            totalLabel.textContent = `${intAdminTotal.toLocaleString()} ${intAdminTotal === 1 ? 'interview' : 'interviews'}`;
        }

        renderInterviewsAdminList(allInterviewsAdmin);

        if (loadMoreBtn) {
            const hasMore = batch.length === INT_ADMIN_PAGE_SIZE && intAdminOffset < intAdminTotal;
            loadMoreBtn.classList.toggle('d-none', !hasMore);
        }
    } catch (err) {
        if (seq !== intAdminSeq) return;
        if (isMissingTableError(err)) {
            showSetupBanner();
            list.innerHTML = `<div class="empty-state"><i class="fas fa-database"></i><p>Run the one-time Interviews SQL setup script above to enable interview storage.</p></div>`;
        } else if (reset) {
            list.innerHTML = `<div class="empty-state"><i class="fas fa-exclamation-circle"></i><p>Failed to load interviews.</p></div>`;
        }
        console.warn('[Interviews Admin] Load warning:', err.message);
    }
}

function renderInterviewsAdminList(items) {
    const list = document.getElementById('int-list');
    if (!list) return;

    if (!items.length) {
        list.innerHTML = `<div class="empty-state"><i class="fas fa-comments"></i><p>No interviews yet. Add your first interview above!</p></div>`;
        return;
    }

    list.innerHTML = items.map(item => {
        const interviewee = item.interviewee_name || item.title;
        const dateStr = new Date(item.interview_date || item.published_at || item.created_at)
            .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

        const statusBadge = item.status === 'published'
            ? `<span class="badge-status published"><i class="fas fa-circle"></i> Published</span>`
            : `<span class="badge-status draft"><i class="fas fa-circle"></i> Draft</span>`;

        const featStar = item.featured
            ? `<span class="featured-star active" title="Featured Interview"><i class="fas fa-star"></i></span>`
            : `<span class="featured-star" title="Not featured"><i class="far fa-star"></i></span>`;

        const thumb = (item.cover_display !== 'placeholder' && item.cover_image)
            ? `<img src="${escIntAdm(item.cover_image)}" alt="Cover" style="width:34px; height:34px; border-radius:6px; object-fit:cover; flex-shrink:0;">`
            : '';

        const authorThumb = (item.author_display === 'photo' && item.author_image)
            ? `<img src="${escIntAdm(item.author_image)}" alt="Author" style="width:18px; height:18px; border-radius:50%; object-fit:cover; vertical-align:middle; margin-right:3px;">`
            : '';

        const viewBtn = item.status === 'published'
            ? `<a href="${getAdminInterviewLiveUrl(item)}" target="_blank" class="action-btn" title="View live interview" style="text-decoration:none;"><i class="fas fa-external-link-alt"></i></a>`
            : '';

        return `
        <div class="post-row" data-id="${item.id}">
            <div class="post-row-main">
                <div class="post-row-title">
                    ${featStar}
                    ${thumb}
                    <span>${authorThumb}${escIntAdm(interviewee)}</span>
                    ${item.interview_number ? `<span class="text-muted" style="font-size:12px; font-weight:500;">(No. ${item.interview_number})</span>` : ''}
                </div>
                <div class="post-row-meta">
                    <span class="blog-tag-sm">${escIntAdm(item.series || 'Interview')}</span>
                    ${item.interviewer_name ? `<span><i class="fas fa-comments"></i> By ${escIntAdm(item.interviewer_name)}</span>` : ''}
                    <span><i class="fas fa-calendar"></i> ${dateStr}</span>
                    ${statusBadge}
                </div>
            </div>
            <div class="post-row-actions">
                ${viewBtn}
                <button class="action-btn edit-btn" onclick="startEditInterview('${item.id}')" title="Edit interview"><i class="fas fa-pen"></i></button>
                <button class="action-btn feat-btn" onclick="toggleInterviewFeatured('${item.id}', ${!item.featured})" title="${item.featured ? 'Remove featured' : 'Feature in spotlight'}"><i class="${item.featured ? 'fas' : 'far'} fa-star"></i></button>
                <button class="action-btn" onclick="toggleInterviewPublish('${item.id}', '${item.status}')" title="${item.status === 'published' ? 'Unpublish' : 'Publish'}">
                    <i class="fas fa-${item.status === 'published' ? 'eye-slash' : 'globe'}"></i>
                </button>
                <button class="action-btn delete-btn" onclick="confirmDeleteInterview('${item.id}', '${escIntAdm(interviewee).replace(/'/g, "\\'")}')" title="Delete interview"><i class="fas fa-trash"></i></button>
            </div>
        </div>`;
    }).join('');
}

/* ═══════════════════════════════════════════════════════════════════════════
   EVENTS
═══════════════════════════════════════════════════════════════════════════ */
function bindInterviewsEvents() {
    const intTabBtn = document.getElementById('interviews-tab');
    if (intTabBtn) {
        const onActivate = () => {
            initInterviewsQuill();
            setTimeout(() => {
                if (intQuillEditor) intQuillEditor.enable(true);
            }, 50);
        };
        intTabBtn.addEventListener('shown.bs.tab', onActivate);
        intTabBtn.addEventListener('click', onActivate);
    }

    const quillWrapper = document.querySelector('#interviews-panel .quill-wrapper');
    if (quillWrapper) {
        quillWrapper.addEventListener('click', (e) => {
            if (!e.target.closest('.ql-toolbar') && intQuillEditor) {
                intQuillEditor.focus();
            }
        });
    }

    // Insert Q&A Turn helper button
    const insertQaBtn = document.getElementById('int-insert-qa-btn');
    if (insertQaBtn) {
        insertQaBtn.addEventListener('click', () => {
            if (!intQuillEditor) return;
            const intervieweeName = (document.getElementById('int-interviewee-name')?.value || 'INTERVIEWEE').trim().toUpperCase();
            const len = intQuillEditor.getLength();
            const index = Math.max(0, len - 1);
            intQuillEditor.insertText(index, `\nINTERVIEWER: `, 'bold', true);
            intQuillEditor.insertText(index + `\nINTERVIEWER: `.length, `Your question here...\n\n`);
            const nextIdx = intQuillEditor.getLength() - 1;
            intQuillEditor.insertText(nextIdx, `${intervieweeName}: `, 'bold', true);
            intQuillEditor.insertText(nextIdx + `${intervieweeName}: `.length, `Response here...\n`);
            intQuillEditor.focus();
        });
    }

    // Copy setup SQL button
    const copySqlBtn = document.getElementById('int-copy-sql-btn');
    if (copySqlBtn) {
        copySqlBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(INT_SETUP_SQL);
                showIntToast('SQL setup script copied! Paste it into Supabase SQL Editor.');
            } catch (e) {
                showIntToast('Could not copy automatically — open supabase_interviews_setup.sql in the project folder.', true);
            }
        });
    }

    // Form submit & cancel
    document.getElementById('int-form')?.addEventListener('submit', handleInterviewSubmit);
    document.getElementById('int-cancel-btn')?.addEventListener('click', resetInterviewForm);

    // Cover image preview & remove
    const coverFileInput   = document.getElementById('int-cover-file');
    const coverPreview     = document.getElementById('int-cover-preview');
    const coverRemoveBtn   = document.getElementById('int-remove-cover-btn');
    const coverUrlInput    = document.getElementById('int-current-cover-url');
    const coverImageRadio  = document.getElementById('int-cover-display-image');
    const coverPhRadio     = document.getElementById('int-cover-display-placeholder');

    if (coverFileInput && coverPreview) {
        coverFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                coverPreview.src = URL.createObjectURL(file);
                coverPreview.style.display = 'block';
                if (coverRemoveBtn) coverRemoveBtn.style.display = 'inline-block';
                if (coverImageRadio) coverImageRadio.checked = true;
            }
        });
    }

    if (coverRemoveBtn) {
        coverRemoveBtn.addEventListener('click', () => {
            if (coverFileInput) coverFileInput.value = '';
            if (coverUrlInput) coverUrlInput.value = '';
            if (coverPreview) { coverPreview.src = ''; coverPreview.style.display = 'none'; }
            coverRemoveBtn.style.display = 'none';
            if (coverPhRadio) coverPhRadio.checked = true;
        });
    }

    // Author photo preview & remove
    const authorFileInput    = document.getElementById('int-author-file');
    const authorPreview      = document.getElementById('int-author-preview');
    const authorRemoveBtn    = document.getElementById('int-remove-author-btn');
    const authorUrlInput     = document.getElementById('int-current-author-url');
    const authorPhotoRadio   = document.getElementById('int-author-display-photo');
    const authorInitialsRadio= document.getElementById('int-author-display-initials');

    if (authorFileInput && authorPreview) {
        authorFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                authorPreview.src = URL.createObjectURL(file);
                authorPreview.style.display = 'block';
                if (authorRemoveBtn) authorRemoveBtn.style.display = 'inline-block';
                if (authorPhotoRadio) authorPhotoRadio.checked = true;
            }
        });
    }

    if (authorRemoveBtn) {
        authorRemoveBtn.addEventListener('click', () => {
            if (authorFileInput) authorFileInput.value = '';
            if (authorUrlInput) authorUrlInput.value = '';
            if (authorPreview) { authorPreview.src = ''; authorPreview.style.display = 'none'; }
            authorRemoveBtn.style.display = 'none';
            if (authorInitialsRadio) authorInitialsRadio.checked = true;
        });
    }

    // Server-side search, series filter & load more
    const intSearch = document.getElementById('int-search');
    if (intSearch) {
        let timer = null;
        intSearch.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(() => loadInterviewsAdmin(true), 300);
        });
    }
    document.getElementById('int-filter-series')?.addEventListener('change', () => loadInterviewsAdmin(true));
    document.getElementById('int-load-more-btn')?.addEventListener('click', () => loadInterviewsAdmin(false));
}

/* ═══════════════════════════════════════════════════════════════════════════
   CREATE / UPDATE
═══════════════════════════════════════════════════════════════════════════ */
async function handleInterviewSubmit(e) {
    e.preventDefault();

    const intervieweeName = (document.getElementById('int-interviewee-name')?.value || '').trim();
    const rawTitle        = (document.getElementById('int-title')?.value || '').trim();
    const title           = rawTitle || intervieweeName;
    const series          = document.getElementById('int-series')?.value || 'The Art of Fiction';
    const numVal          = document.getElementById('int-number')?.value;
    const interviewNumber = numVal ? parseInt(numVal, 10) : null;
    const issueLabel      = (document.getElementById('int-issue')?.value || '').trim() || null;
    const interviewerName = (document.getElementById('int-interviewer-name')?.value || '').trim() || null;
    const interviewDate   = document.getElementById('int-date')?.value || null;
    const intervieweeBio  = (document.getElementById('int-interviewee-bio')?.value || '').trim() || null;
    const introduction    = (document.getElementById('int-introduction')?.value || '').trim() || null;
    const pullQuote       = (document.getElementById('int-pull-quote')?.value || '').trim() || null;
    const transcript      = intQuillEditor ? intQuillEditor.root.innerHTML : '';
    const textLen         = intQuillEditor ? intQuillEditor.getText().trim().length : transcript.length;
    const status          = document.getElementById('int-status')?.value || 'draft';
    const featured        = document.getElementById('int-featured')?.checked || false;

    const coverDisplay    = document.querySelector('input[name="int-cover-display"]:checked')?.value || 'placeholder';
    const authorDisplay   = document.querySelector('input[name="int-author-display"]:checked')?.value || 'initials';

    if (!intervieweeName) return showIntFormError('Please enter the interviewee name.');
    if (textLen < 20) return showIntFormError('Please enter the interview transcript (at least 20 characters).');

    clearIntFormError();
    setIntFormLoading(true, 'Saving…');

    try {
        let coverImage = document.getElementById('int-current-cover-url')?.value || null;
        const coverFile = document.getElementById('int-cover-file')?.files?.[0];
        if (coverFile) {
            setIntFormLoading(true, 'Uploading cover image…');
            coverImage = await uploadInterviewImage(coverFile, 'lr-interviews-covers');
        }

        let authorImage = document.getElementById('int-current-author-url')?.value || null;
        const authorFile = document.getElementById('int-author-file')?.files?.[0];
        if (authorFile) {
            setIntFormLoading(true, 'Uploading author photo…');
            authorImage = await uploadInterviewImage(authorFile, 'lr-interviews-authors');
        }

        const { data: { user } } = await supabaseClient.auth.getUser();

        const payload = {
            title,
            interviewee_name: intervieweeName,
            interviewee_bio:  intervieweeBio,
            interviewer_name: interviewerName,
            series,
            interview_number: Number.isNaN(interviewNumber) ? null : interviewNumber,
            issue_label:      issueLabel,
            interview_date:   interviewDate,
            introduction,
            pull_quote:       pullQuote,
            transcript,
            cover_image:      coverImage,
            cover_display:    coverImage ? coverDisplay : 'placeholder',
            author_image:     authorImage,
            author_display:   authorImage ? authorDisplay : 'initials',
            status,
            featured,
            author_id:        user?.id || null,
            updated_at:       new Date().toISOString()
        };

        if (status === 'published' && !intEditingId) {
            payload.published_at = new Date().toISOString();
        }

        if (intEditingId) {
            if (status === 'published') {
                const existing = allInterviewsAdmin.find(i => i.id === intEditingId);
                if (existing && existing.status !== 'published') {
                    payload.published_at = new Date().toISOString();
                }
            }
            const { error } = await supabaseClient.from('lr_interviews').update(payload).eq('id', intEditingId);
            if (error) throw error;
            showIntToast('Interview updated successfully!');
        } else {
            const { error } = await supabaseClient.from('lr_interviews').insert([payload]);
            if (error) throw error;
            showIntToast(status === 'published' ? 'Interview published!' : 'Interview saved as draft.');
        }

        resetInterviewForm();
        await Promise.allSettled([loadInterviewsStats(), loadInterviewsAdmin()]);
    } catch (err) {
        showIntFormError('Error saving interview: ' + err.message);
        console.error('[Interviews Admin] Save error:', err);
    } finally {
        setIntFormLoading(false);
    }
}

/* ═══════════════════════════════════════════════════════════════════════════
   EDIT / TOGGLE / DELETE
═══════════════════════════════════════════════════════════════════════════ */
async function startEditInterview(id) {
    const { data: item, error } = await supabaseClient.from('lr_interviews').select('*').eq('id', id).single();
    if (error || !item) {
        showIntToast('Could not load interview for editing.', true);
        return;
    }

    intEditingId = id;

    setIntVal('int-interviewee-name', item.interviewee_name);
    setIntVal('int-title',            item.title !== item.interviewee_name ? item.title : '');
    setIntVal('int-series',           item.series || 'The Art of Fiction');
    setIntVal('int-number',           item.interview_number || '');
    setIntVal('int-issue',            item.issue_label || '');
    setIntVal('int-interviewer-name', item.interviewer_name || '');
    setIntVal('int-date',             item.interview_date || '');
    setIntVal('int-interviewee-bio',  item.interviewee_bio || '');
    setIntVal('int-introduction',     item.introduction || '');
    setIntVal('int-pull-quote',       item.pull_quote || '');
    setIntVal('int-status',           item.status || 'draft');

    const featEl = document.getElementById('int-featured');
    if (featEl) featEl.checked = !!item.featured;

    // Cover preview & display radio
    const coverFile       = document.getElementById('int-cover-file');
    const coverUrlInput   = document.getElementById('int-current-cover-url');
    const coverPreview    = document.getElementById('int-cover-preview');
    const coverRemoveBtn  = document.getElementById('int-remove-cover-btn');
    const coverImageRadio = document.getElementById('int-cover-display-image');
    const coverPhRadio    = document.getElementById('int-cover-display-placeholder');

    if (coverFile) coverFile.value = '';
    if (item.cover_image) {
        if (coverUrlInput) coverUrlInput.value = item.cover_image;
        if (coverPreview) { coverPreview.src = item.cover_image; coverPreview.style.display = 'block'; }
        if (coverRemoveBtn) coverRemoveBtn.style.display = 'inline-block';
    } else {
        if (coverUrlInput) coverUrlInput.value = '';
        if (coverPreview) { coverPreview.src = ''; coverPreview.style.display = 'none'; }
        if (coverRemoveBtn) coverRemoveBtn.style.display = 'none';
    }
    if (item.cover_display === 'image' && item.cover_image && coverImageRadio) {
        coverImageRadio.checked = true;
    } else if (coverPhRadio) {
        coverPhRadio.checked = true;
    }

    // Author photo preview & display radio
    const authorFile          = document.getElementById('int-author-file');
    const authorUrlInput      = document.getElementById('int-current-author-url');
    const authorPreview       = document.getElementById('int-author-preview');
    const authorRemoveBtn     = document.getElementById('int-remove-author-btn');
    const authorPhotoRadio    = document.getElementById('int-author-display-photo');
    const authorInitialsRadio = document.getElementById('int-author-display-initials');

    if (authorFile) authorFile.value = '';
    if (item.author_image) {
        if (authorUrlInput) authorUrlInput.value = item.author_image;
        if (authorPreview) { authorPreview.src = item.author_image; authorPreview.style.display = 'block'; }
        if (authorRemoveBtn) authorRemoveBtn.style.display = 'inline-block';
    } else {
        if (authorUrlInput) authorUrlInput.value = '';
        if (authorPreview) { authorPreview.src = ''; authorPreview.style.display = 'none'; }
        if (authorRemoveBtn) authorRemoveBtn.style.display = 'none';
    }
    if (item.author_display === 'photo' && item.author_image && authorPhotoRadio) {
        authorPhotoRadio.checked = true;
    } else if (authorInitialsRadio) {
        authorInitialsRadio.checked = true;
    }

    // Transcript in Quill
    if (intQuillEditor) {
        if (item.transcript && !/<[a-z][\s\S]*>/i.test(item.transcript)) {
            intQuillEditor.setText(item.transcript);
        } else {
            intQuillEditor.root.innerHTML = item.transcript || '';
        }
    }

    const heading   = document.getElementById('int-form-heading');
    const submitBtn = document.getElementById('int-submit-btn');
    const cancelBtn = document.getElementById('int-cancel-btn');
    if (heading)   heading.innerHTML = '<i class="fas fa-edit"></i> Edit Interview';
    if (submitBtn) submitBtn.innerHTML = '<i class="fas fa-save"></i> Update Interview';
    if (cancelBtn) cancelBtn.style.display = 'inline-flex';

    document.getElementById('int-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function toggleInterviewPublish(id, currentStatus) {
    try {
        const newStatus = currentStatus === 'published' ? 'draft' : 'published';
        const updateData = { status: newStatus, updated_at: new Date().toISOString() };
        if (newStatus === 'published') updateData.published_at = new Date().toISOString();

        const { error } = await supabaseClient.from('lr_interviews').update(updateData).eq('id', id);
        if (error) throw error;

        showIntToast(newStatus === 'published' ? 'Interview published!' : 'Interview moved to draft.');
        await Promise.allSettled([loadInterviewsStats(), loadInterviewsAdmin()]);
    } catch (err) {
        showIntToast('Error updating interview status.', true);
    }
}

async function toggleInterviewFeatured(id, setFeatured) {
    try {
        const { error } = await supabaseClient
            .from('lr_interviews')
            .update({ featured: setFeatured, updated_at: new Date().toISOString() })
            .eq('id', id);
        if (error) throw error;

        showIntToast(setFeatured ? 'Interview featured in spotlight!' : 'Removed from spotlight.');
        await Promise.allSettled([loadInterviewsStats(), loadInterviewsAdmin()]);
    } catch (err) {
        showIntToast('Error updating featured state.', true);
    }
}

function confirmDeleteInterview(id, title) {
    const modal   = document.getElementById('int-delete-modal');
    const titleEl = document.getElementById('int-delete-title');
    if (titleEl) titleEl.textContent = title;

    const confirmBtn = document.getElementById('int-confirm-delete-btn');
    if (confirmBtn) {
        const newBtn = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);
        newBtn.addEventListener('click', () => deleteInterview(id));
    }

    if (modal) new bootstrap.Modal(modal).show();
}

async function deleteInterview(id) {
    try {
        const { error } = await supabaseClient.from('lr_interviews').delete().eq('id', id);
        if (error) throw error;

        const modal = bootstrap.Modal.getInstance(document.getElementById('int-delete-modal'));
        if (modal) modal.hide();

        showIntToast('Interview deleted.');
        await Promise.allSettled([loadInterviewsStats(), loadInterviewsAdmin()]);
    } catch (err) {
        showIntToast('Error deleting interview: ' + err.message, true);
    }
}

function resetInterviewForm() {
    intEditingId = null;
    document.getElementById('int-form')?.reset();
    if (intQuillEditor) intQuillEditor.root.innerHTML = '';

    const coverFile      = document.getElementById('int-cover-file');
    const coverUrlInput  = document.getElementById('int-current-cover-url');
    const coverPreview   = document.getElementById('int-cover-preview');
    const coverRemoveBtn = document.getElementById('int-remove-cover-btn');
    if (coverFile) coverFile.value = '';
    if (coverUrlInput) coverUrlInput.value = '';
    if (coverPreview) { coverPreview.src = ''; coverPreview.style.display = 'none'; }
    if (coverRemoveBtn) coverRemoveBtn.style.display = 'none';
    const coverPhRadio = document.getElementById('int-cover-display-placeholder');
    if (coverPhRadio) coverPhRadio.checked = true;

    const authorFile      = document.getElementById('int-author-file');
    const authorUrlInput  = document.getElementById('int-current-author-url');
    const authorPreview   = document.getElementById('int-author-preview');
    const authorRemoveBtn = document.getElementById('int-remove-author-btn');
    if (authorFile) authorFile.value = '';
    if (authorUrlInput) authorUrlInput.value = '';
    if (authorPreview) { authorPreview.src = ''; authorPreview.style.display = 'none'; }
    if (authorRemoveBtn) authorRemoveBtn.style.display = 'none';
    const authorInitialsRadio = document.getElementById('int-author-display-initials');
    if (authorInitialsRadio) authorInitialsRadio.checked = true;

    const heading   = document.getElementById('int-form-heading');
    const submitBtn = document.getElementById('int-submit-btn');
    const cancelBtn = document.getElementById('int-cancel-btn');
    if (heading)   heading.innerHTML = '<i class="fas fa-plus-circle"></i> Add New Interview';
    if (submitBtn) submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Save Interview';
    if (cancelBtn) cancelBtn.style.display = 'none';

    clearIntFormError();
}

/* ═══════════════════════════════════════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════════════════════════════════════ */
function isMissingTableError(err) {
    const msg = (err?.message || '').toLowerCase();
    return err?.code === '42P01' || err?.code === 'PGRST205' || msg.includes('could not find the table') || msg.includes('does not exist');
}

function showSetupBanner() {
    document.getElementById('int-db-setup-alert')?.classList.remove('d-none');
}

function hideSetupBanner() {
    document.getElementById('int-db-setup-alert')?.classList.add('d-none');
}

function setIntVal(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
}

function setIntFormLoading(state, text = 'Saving…') {
    const btn = document.getElementById('int-submit-btn');
    if (!btn) return;
    btn.disabled = state;
    if (state) {
        btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${text}`;
    } else {
        btn.innerHTML = intEditingId
            ? '<i class="fas fa-save"></i> Update Interview'
            : '<i class="fas fa-paper-plane"></i> Save Interview';
    }
}

function showIntFormError(msg) {
    const el = document.getElementById('int-form-error');
    if (el) { el.textContent = msg; el.style.display = 'block'; }
}

function clearIntFormError() {
    const el = document.getElementById('int-form-error');
    if (el) { el.textContent = ''; el.style.display = 'none'; }
}

function showIntToast(msg, isError = false) {
    const toast    = document.getElementById('toast-notification');
    const toastMsg = document.getElementById('toast-msg');
    if (!toast || !toastMsg) return;
    toastMsg.textContent = msg;
    toast.className = `toast-notification ${isError ? 'error' : 'success'} show`;
    setTimeout(() => toast.classList.remove('show'), 3500);
}

function slugifyIntAdm(text) {
    return String(text || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'interview';
}

function getAdminInterviewLiveUrl(item) {
    if (!item) return 'lr-interviews.html';
    if (window.location.protocol === 'file:') {
        return `lr-interview.html?id=${encodeURIComponent(item.id)}`;
    }
    return `/literary-magazine/interviews/${encodeURIComponent(slugifyIntAdm(item.interviewee_name || item.title))}`;
}

function escIntAdm(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
