// App State Management
let updates = [];
let filteredUpdates = [];
let selectedId = null;
let activeFilter = 'all';
let searchQuery = '';
let isFetching = false;

// DOM Elements
const notesContainer = document.getElementById('notes-container');
const searchInput = document.getElementById('search-input');
const refreshBtn = document.getElementById('refresh-btn');
const spinner = document.getElementById('spinner');
const typeFilters = document.getElementById('type-filters');
const feedStatus = document.getElementById('feed-status');

// Loading/Error Views
const loadingView = document.getElementById('loading-view');
const errorView = document.getElementById('error-view');
const errorMessage = document.getElementById('error-message');
const retryBtn = document.getElementById('retry-btn');

// Composer Elements
const composerCard = document.getElementById('composer-card');
const composerPlaceholder = document.getElementById('composer-placeholder');
const composerActive = document.getElementById('composer-active');
const cancelComposeBtn = document.getElementById('cancel-compose-btn');
const composerSelectedType = document.getElementById('composer-selected-type');
const composerSelectedDate = document.getElementById('composer-selected-date');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const ringProgress = document.getElementById('ring-progress');
const tweetBtn = document.getElementById('tweet-btn');

// SVG Configuration for Progress Ring
const RING_CIRCUMFERENCE = 56.54; // 2 * pi * r (r=9)

// Format timestamps
function formatTime(timestamp) {
    const date = new Date(timestamp * 1000);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + date.toLocaleDateString();
}

// Fetch Release Notes
async function fetchReleaseNotes(forceRefresh = false) {
    if (isFetching) return;
    
    isFetching = true;
    showLoading(true);
    showError(false);
    
    refreshBtn.classList.add('loading');
    refreshBtn.disabled = true;
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        
        if (result.success) {
            updates = result.data;
            applyFilters();
            
            // Set status text
            let statusHTML = `<span>Last updated: ${formatTime(result.timestamp)}</span>`;
            if (result.warning) {
                statusHTML = `<div class="warning-banner">${result.warning}</div>`;
            } else if (result.cached) {
                statusHTML += ` <span style="opacity: 0.7;">(Loaded from cache)</span>`;
            }
            feedStatus.innerHTML = statusHTML;
        } else {
            throw new Error(result.error || 'Failed to fetch release notes.');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        errorMessage.innerText = error.message || 'Could not fetch release notes at this time.';
        showError(true);
    } finally {
        isFetching = false;
        showLoading(false);
        refreshBtn.classList.remove('loading');
        refreshBtn.disabled = false;
    }
}

// Show/Hide Views
function showLoading(show) {
    if (show) {
        loadingView.classList.remove('hidden');
        notesContainer.classList.add('hidden');
    } else {
        loadingView.classList.add('hidden');
        notesContainer.classList.remove('hidden');
    }
}

function showError(show) {
    if (show) {
        errorView.classList.remove('hidden');
        notesContainer.classList.add('hidden');
        loadingView.classList.add('hidden');
    } else {
        errorView.classList.add('hidden');
    }
}

// Render Release Notes Cards
function renderCards() {
    notesContainer.innerHTML = '';
    
    if (filteredUpdates.length === 0) {
        notesContainer.innerHTML = `
            <div class="loading-view" style="padding: 4rem 2rem;">
                <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <h3>No updates found</h3>
                <p style="color: var(--text-muted); font-size: 0.9rem;">Try broadening your search or selection.</p>
            </div>
        `;
        return;
    }
    
    filteredUpdates.forEach(item => {
        const isSelected = item.id === selectedId;
        const card = document.createElement('article');
        card.className = `note-card ${isSelected ? 'selected' : ''}`;
        card.setAttribute('data-id', item.id);
        
        // Map badge class based on type
        const typeLower = item.type.toLowerCase();
        let badgeClass = 'badge-general';
        if (typeLower === 'feature') badgeClass = 'badge-feature';
        else if (typeLower === 'announcement') badgeClass = 'badge-announcement';
        else if (typeLower === 'issue') badgeClass = 'badge-issue';
        else if (typeLower === 'deprecated') badgeClass = 'badge-deprecated';
        
        card.innerHTML = `
            <div class="note-card-header">
                <div class="note-card-meta">
                    <span class="badge ${badgeClass}">${item.type}</span>
                    <span class="date-badge">${item.date}</span>
                </div>
                <div class="card-action-indicator">
                    <!-- Checkmark Icon -->
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                </div>
            </div>
            <div class="note-card-body">
                ${item.content_html}
            </div>
            <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="note-card-link-out">
                <span>View Google documentation</span>
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="7" y1="17" x2="17" y2="7"></line>
                    <polyline points="7 7 17 7 17 17"></polyline>
                </svg>
            </a>
        `;
        
        // Card Click Handler
        card.addEventListener('click', (e) => {
            // If clicking inside a link inside body, let it navigate
            if (e.target.tagName === 'A' || e.target.closest('a')) {
                return;
            }
            selectUpdate(item.id);
        });
        
        notesContainer.appendChild(card);
    });
}

// Select Update to Compose Tweet
function selectUpdate(id) {
    if (selectedId === id) {
        // Toggle off if clicking selected card again
        clearSelection();
        return;
    }
    
    selectedId = id;
    
    // Find the update details
    const selectedUpdate = updates.find(item => item.id === id);
    if (!selectedUpdate) return;
    
    // Update active state in DOM lists
    document.querySelectorAll('.note-card').forEach(card => {
        if (card.getAttribute('data-id') === id) {
            card.classList.add('selected');
        } else {
            card.classList.remove('selected');
        }
    });
    
    // Populate Composer details
    composerPlaceholder.classList.add('hidden');
    composerActive.classList.remove('hidden');
    
    // Update badge class
    const typeLower = selectedUpdate.type.toLowerCase();
    composerSelectedType.className = 'badge';
    if (typeLower === 'feature') composerSelectedType.classList.add('badge-feature');
    else if (typeLower === 'announcement') composerSelectedType.classList.add('badge-announcement');
    else if (typeLower === 'issue') composerSelectedType.classList.add('badge-issue');
    else if (typeLower === 'deprecated') composerSelectedType.classList.add('badge-deprecated');
    else composerSelectedType.classList.add('badge-general');
    
    composerSelectedType.innerText = selectedUpdate.type;
    composerSelectedDate.innerText = selectedUpdate.date;
    
    // Set text in text area
    tweetTextarea.value = selectedUpdate.default_tweet;
    
    // Trigger textarea update count
    updateCharCount();
    
    // Smooth scroll composer into view on mobile
    if (window.innerWidth < 992) {
        composerCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// Clear active composer state
function clearSelection() {
    selectedId = null;
    document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
    
    composerActive.classList.add('hidden');
    composerPlaceholder.classList.remove('hidden');
}

// Update character counters and ring progress
function updateCharCount() {
    const text = tweetTextarea.value;
    const len = text.length;
    const remaining = 280 - len;
    
    charCounter.innerText = remaining;
    
    // Ring Progress calculation
    let dashoffset = RING_CIRCUMFERENCE;
    if (len <= 280) {
        dashoffset = RING_CIRCUMFERENCE - (len / 280) * RING_CIRCUMFERENCE;
    } else {
        dashoffset = 0; // Exceeded, complete the ring
    }
    ringProgress.style.strokeDashoffset = dashoffset;
    
    // Color states and validation
    charCounter.className = '';
    tweetBtn.disabled = len === 0;
    
    if (remaining < 0) {
        charCounter.classList.add('danger');
        ringProgress.style.stroke = '#f43f5e'; // Red
        tweetBtn.disabled = true; // Block Tweeting if limit exceeded
    } else if (remaining <= 20) {
        charCounter.classList.add('warning');
        ringProgress.style.stroke = '#f59e0b'; // Amber warning
    } else {
        ringProgress.style.stroke = '#4285F4'; // Standard Blue
    }
}

// Apply Search & Filter options
function applyFilters() {
    filteredUpdates = updates.filter(item => {
        // Category pill filter
        if (activeFilter !== 'all') {
            if (item.type.toLowerCase() !== activeFilter) return false;
        }
        
        // Search text filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            const inText = item.content_text.toLowerCase().includes(query);
            const inDate = item.date.toLowerCase().includes(query);
            const inType = item.type.toLowerCase().includes(query);
            return inText || inDate || inType;
        }
        
        return true;
    });
    
    // If selected update is no longer visible in filtered list, clear selection
    if (selectedId && !filteredUpdates.some(item => item.id === selectedId)) {
        clearSelection();
    }
    
    renderCards();
}

// Tweet post launcher
function publishTweet() {
    const tweetText = tweetTextarea.value;
    if (!tweetText) return;
    
    // Twitter web intent URL
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    
    // Open in new tab
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
}

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
    // Initial fetch
    fetchReleaseNotes();
    
    // Refresh Button Click
    refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });
    
    // Retry Button Click
    retryBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });
    
    // Search Input
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim();
        applyFilters();
    });
    
    // Pills filter buttons
    typeFilters.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        
        // Update active class
        typeFilters.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        
        activeFilter = pill.getAttribute('data-type');
        applyFilters();
    });
    
    // Textarea editing
    tweetTextarea.addEventListener('input', updateCharCount);
    
    // Cancel Compose Selection
    cancelComposeBtn.addEventListener('click', clearSelection);
    
    // Post Tweet Button
    tweetBtn.addEventListener('click', publishTweet);
});
