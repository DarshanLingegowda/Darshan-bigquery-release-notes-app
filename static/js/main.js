// Application State
let state = {
    releases: [],
    filteredReleases: [],
    selectedRelease: null,
    selectedTemplate: 'launch',
    filterType: 'all',
    searchQuery: '',
    loading: false,
    lastFetched: null
};

// DOM Elements
const elements = {
    feedCards: document.getElementById('feed-cards'),
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    lastFetchedTime: document.getElementById('last-fetched-time'),
    totalCount: document.getElementById('total-count'),
    searchInput: document.getElementById('search-input'),
    filterPills: document.getElementById('filter-pills'),
    
    // Tweeter Pane
    tweeterPlaceholder: document.getElementById('tweeter-placeholder'),
    tweeterWorkspace: document.getElementById('tweeter-workspace'),
    refDate: document.getElementById('ref-date'),
    refBadge: document.getElementById('ref-badge'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    charCount: document.getElementById('char-count'),
    progressCircle: document.getElementById('progress-circle'),
    btnTweet: document.getElementById('btn-tweet'),
    btnCopy: document.getElementById('btn-copy'),
    templateButtons: document.querySelectorAll('.template-btn'),
    tweetPreviewText: document.getElementById('tweet-preview-text'),
    
    // Toast
    toast: document.getElementById('toast')
};

// Templates Definitions
const TWEET_TEMPLATES = {
    launch: (release, contentSummary) => {
        const typeEmoji = getEmojiForType(release.type);
        return `🚀 BigQuery ${release.type} Update! (${release.date})\n\n${typeEmoji} ${contentSummary}\n\nRead more details here 👇\n${release.link} #BigQuery #GoogleCloud #DataEngineering`;
    },
    insight: (release, contentSummary) => {
        return `💡 Tech Insight: BigQuery ${release.type} [${release.date}]\n\n📝 ${contentSummary}\n\nFull release notes here:\n${release.link} #BigQuery #GCP #DataEngineers`;
    },
    quick: (release, contentSummary) => {
        return `📰 GCP Update: BigQuery ${release.type} (${release.date})\n\n${contentSummary}\n\n🔗 ${release.link}`;
    }
};

// Helper: Get Emoji based on Update Type
function getEmojiForType(type) {
    const t = type.toLowerCase();
    if (t.includes('feature')) return '🌟';
    if (t.includes('issue') || t.includes('bug')) return '⚠️';
    if (t.includes('deprecated')) return '🛑';
    if (t.includes('change')) return '🔄';
    return '⚡';
}

// Helper: Strip HTML tags and clean up whitespace
function cleanTextContent(html) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    // Replace anchor tags with their text + (url) if we want, or just text. Let's just keep text.
    let text = tempDiv.textContent || tempDiv.innerText || '';
    
    // Normalize spaces and linebreaks
    text = text.replace(/\s+/g, ' ').trim();
    
    // Shorten if too long (leaves room for templates and links)
    if (text.length > 130) {
        text = text.substring(0, 127) + '...';
    }
    
    return text;
}

// Helper: Escape HTML to prevent injection in mock preview
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}

// Helper: Format Tweet Preview text (highlighting hashtags and links)
function formatTweetPreview(text) {
    let escaped = escapeHtml(text);
    // Highlight hashtags
    escaped = escaped.replace(/#(\w+)/g, '<span class="hashtag">#$1</span>');
    // Highlight links (http/https)
    escaped = escaped.replace(/(https?:\/\/[^\s]+)/g, '<span class="link">$1</span>');
    return escaped;
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchReleases(false);
});

// Event Listeners Setup
function setupEventListeners() {
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    elements.searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        filterAndRender();
    });

    // Filter Pills Event delegation
    elements.filterPills.addEventListener('click', (e) => {
        const pill = e.target.closest('.filter-pill');
        if (!pill) return;
        
        // Remove active class from all pills
        elements.filterPills.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        
        state.filterType = pill.dataset.type;
        filterAndRender();
    });

    // Template Selector Buttons
    elements.templateButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            elements.templateButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.selectedTemplate = btn.dataset.template;
            updateTweetDraft();
        });
    });

    // Textarea input character count update
    elements.tweetTextarea.addEventListener('input', () => {
        updateCharacterCount();
    });

    // Copy Tweet Button
    elements.btnCopy.addEventListener('click', copyTweetToClipboard);

    // Tweet Button
    elements.btnTweet.addEventListener('click', openTwitterIntent);
}

// Fetch Release Notes from Backend API
async function fetchReleases(forceRefresh = false) {
    if (state.loading) return;
    
    setLoading(true);
    
    try {
        const response = await fetch(`/api/releases?refresh=${forceRefresh}`);
        const data = await response.json();
        
        if (data.success) {
            state.releases = data.updates;
            state.lastFetched = data.lastFetched;
            
            // Format and update last fetched time
            updateLastFetchedTime(state.lastFetched);
            elements.totalCount.textContent = state.releases.length;
            
            filterAndRender();
            
            if (forceRefresh) {
                showToast("✨ Release feed successfully updated!");
            }
        } else {
            showToast("❌ Failed to fetch release notes. Please try again.");
            renderEmptyState("Failed to retrieve updates. The feed might be temporarily unavailable.");
        }
    } catch (error) {
        console.error("Fetch error:", error);
        showToast("❌ Error connecting to server.");
        renderEmptyState("Network error connecting to the Flask backend.");
    } finally {
        setLoading(false);
    }
}

// UI State Updates
function setLoading(isLoading) {
    state.loading = isLoading;
    if (isLoading) {
        elements.refreshBtn.classList.add('spinning');
        elements.refreshBtn.disabled = true;
        renderSkeletons();
    } else {
        elements.refreshBtn.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
    }
}

function updateLastFetchedTime(timestamp) {
    if (!timestamp) {
        elements.lastFetchedTime.textContent = 'Never';
        return;
    }
    const date = new Date(timestamp * 1000);
    elements.lastFetchedTime.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Render Skeleton Cards for Loading State
function renderSkeletons() {
    elements.feedCards.innerHTML = '';
    for (let i = 0; i < 4; i++) {
        const skeleton = document.createElement('div');
        skeleton.className = 'skeleton-card';
        elements.feedCards.appendChild(skeleton);
    }
}

// Filter and Render Cards
function filterAndRender() {
    state.filteredReleases = state.releases.filter(release => {
        // 1. Filter by type
        const matchesType = state.filterType === 'all' || 
            release.type.toLowerCase().trim() === state.filterType.toLowerCase();
            
        // 2. Filter by Search Query
        const searchLower = state.searchQuery.toLowerCase();
        const cleanContent = cleanTextContent(release.content).toLowerCase();
        const matchesSearch = !state.searchQuery || 
            release.type.toLowerCase().includes(searchLower) ||
            release.date.toLowerCase().includes(searchLower) ||
            cleanContent.includes(searchLower);
            
        return matchesType && matchesSearch;
    });

    renderFeedCards();
}

// Render the actual list of cards
function renderFeedCards() {
    elements.feedCards.innerHTML = '';
    
    if (state.filteredReleases.length === 0) {
        renderEmptyState(state.releases.length === 0 ? "No release notes loaded." : "No release notes match your search filters.");
        return;
    }

    state.filteredReleases.forEach(release => {
        const card = document.createElement('div');
        card.className = `release-card ${state.selectedRelease && state.selectedRelease.id === release.id ? 'selected' : ''}`;
        card.dataset.id = release.id;
        
        const typeClass = getBadgeClass(release.type);
        
        card.innerHTML = `
            <div class="card-header">
                <div class="card-meta">
                    <span class="card-date">${release.date}</span>
                    <span class="badge ${typeClass}">${release.type}</span>
                </div>
                <a href="${release.link}" target="_blank" class="card-link" title="Open official release notes" onclick="event.stopPropagation();">
                    <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                        <polyline points="15 3 21 3 21 9"></polyline>
                        <line x1="10" y1="14" x2="21" y2="3"></line>
                    </svg>
                </a>
            </div>
            <div class="card-body">
                ${release.content}
            </div>
            <div class="card-footer">
                <button class="btn btn-secondary btn-icon-only select-action-btn" title="Select & draft tweet">
                    <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z"></path>
                    </svg>
                </button>
            </div>
        `;

        card.addEventListener('click', () => {
            selectRelease(release);
        });

        elements.feedCards.appendChild(card);
    });
}

function getBadgeClass(type) {
    const t = type.toLowerCase().trim();
    if (t.includes('feature')) return 'badge-feature';
    if (t.includes('issue') || t.includes('bug')) return 'badge-issue';
    if (t.includes('deprecated')) return 'badge-deprecated';
    if (t.includes('change')) return 'badge-changed';
    return 'badge-general';
}

function renderEmptyState(message) {
    elements.feedCards.innerHTML = `
        <div class="empty-state">
            <svg width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <h3>No Updates Found</h3>
            <p>${message}</p>
        </div>
    `;
}

// Select Release Note Card
function selectRelease(release) {
    state.selectedRelease = release;
    
    // Highlight selected card
    document.querySelectorAll('.release-card').forEach(card => {
        if (card.dataset.id === release.id) {
            card.classList.add('selected');
        } else {
            card.classList.remove('selected');
        }
    });

    // Open Tweeter workspace
    elements.tweeterPlaceholder.style.display = 'none';
    elements.tweeterWorkspace.style.display = 'flex';
    
    // Render info inside workspace
    elements.refDate.textContent = release.date;
    elements.refBadge.textContent = release.type;
    elements.refBadge.className = `badge ${getBadgeClass(release.type)}`;
    
    // Reset active template button to default 'launch' or current state
    elements.templateButtons.forEach(btn => {
        if (btn.dataset.template === state.selectedTemplate) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    updateTweetDraft();
}

// Update Tweet Text Area based on selected template
function updateTweetDraft() {
    if (!state.selectedRelease) return;
    
    const release = state.selectedRelease;
    const cleanContent = cleanTextContent(release.content);
    
    const draftGenerator = TWEET_TEMPLATES[state.selectedTemplate];
    if (draftGenerator) {
        elements.tweetTextarea.value = draftGenerator(release, cleanContent);
        updateCharacterCount();
    }
}

// Character Counter Logic
function updateCharacterCount() {
    const text = elements.tweetTextarea.value;
    const count = text.length;
    const limit = 280;
    
    elements.charCount.textContent = `${count} / ${limit}`;
    
    // Update live Twitter preview text
    elements.tweetPreviewText.innerHTML = formatTweetPreview(text) || '<span style="color: var(--text-muted); font-style: italic;">Your tweet preview will appear here...</span>';
    
    // Color states for warning
    if (count > limit) {
        elements.charCount.className = 'character-count-text error';
        elements.btnTweet.disabled = true;
        elements.btnTweet.style.opacity = 0.5;
        elements.btnTweet.style.pointerEvents = 'none';
    } else if (count > 250) {
        elements.charCount.className = 'character-count-text warning';
        elements.btnTweet.disabled = false;
        elements.btnTweet.style.opacity = 1;
        elements.btnTweet.style.pointerEvents = 'auto';
    } else {
        elements.charCount.className = 'character-count-text';
        elements.btnTweet.disabled = false;
        elements.btnTweet.style.opacity = 1;
        elements.btnTweet.style.pointerEvents = 'auto';
    }
    
    // Update SVG Circle Progress
    const radius = 9;
    const circumference = 2 * Math.PI * radius;
    const percentage = Math.min(count / limit, 1);
    const offset = circumference - (percentage * circumference);
    
    elements.progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    elements.progressCircle.style.strokeDashoffset = offset;
    
    // Update color of circle progress
    if (count > limit) {
        elements.progressCircle.style.stroke = 'var(--badge-issue-text)';
    } else if (count > 250) {
        elements.progressCircle.style.stroke = 'var(--badge-deprecated-text)';
    } else {
        elements.progressCircle.style.stroke = 'var(--accent-indigo)';
    }
}

// Copy to Clipboard
function copyTweetToClipboard() {
    const text = elements.tweetTextarea.value;
    navigator.clipboard.writeText(text).then(() => {
        showToast("📋 Copied to clipboard!");
    }).catch(err => {
        console.error("Failed to copy:", err);
        showToast("❌ Failed to copy to clipboard.");
    });
}

// Open Twitter (X) Web Intent
function openTwitterIntent() {
    const text = elements.tweetTextarea.value;
    if (text.length > 280) {
        showToast("⚠️ Tweet exceeds character limit!");
        return;
    }
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'width=550,height=420');
}

// Show Custom Toast
function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('show');
    
    setTimeout(() => {
        elements.toast.classList.remove('show');
    }, 3000);
}
