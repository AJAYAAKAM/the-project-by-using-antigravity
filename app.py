import time
import hashlib
import re
from flask import Flask, render_template, jsonify, request
import requests
import feedparser
from bs4 import BeautifulSoup

app = Flask(__name__)

# In-memory cache for parsed release notes
# Structure: { 'timestamp': float, 'data': list }
feed_cache = {
    'timestamp': 0,
    'data': None
}
CACHE_DURATION_SEC = 3600  # 1 hour

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def get_hash(text):
    return hashlib.md5(text.encode('utf-8', errors='ignore')).hexdigest()

def clean_text_for_tweet(text):
    # Remove excessive whitespaces
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_release_notes():
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        feed = feedparser.parse(response.content)
        updates = []
        
        for entry in feed.entries:
            date = entry.get('title', 'Unknown Date')
            link = entry.get('link', '')
            summary_html = entry.get('summary', '')
            
            soup = BeautifulSoup(summary_html, 'html.parser')
            
            current_type = 'General'
            current_content_elements = []
            
            # Helper function to compile and add an update
            def add_update(update_type, elements):
                content_html = "".join(str(el) for el in elements).strip()
                if not content_html:
                    return
                
                temp_soup = BeautifulSoup(content_html, 'html.parser')
                content_text = temp_soup.get_text().strip()
                
                # Format a default tweet draft
                clean_text = clean_text_for_tweet(content_text)
                
                # Standard hashtags based on update type
                hashtag = f" #BigQuery"
                if update_type.lower() == 'feature':
                    prefix = "🚀 New BigQuery Feature!"
                elif update_type.lower() == 'announcement':
                    prefix = "📢 BigQuery Announcement:"
                elif update_type.lower() == 'deprecated':
                    prefix = "⚠️ BigQuery Deprecation Warning:"
                elif update_type.lower() == 'issue':
                    prefix = "🛠️ BigQuery Known Issue:"
                else:
                    prefix = "📝 BigQuery Update:"
                
                # Twitter limits free tweets to 280 characters.
                # Let's format the template:
                # [Prefix] ([Date])
                # [Text]
                # [Link] [Hashtag]
                
                meta_len = len(prefix) + len(date) + len(link) + len(hashtag) + 15 # spacing and punctuation
                max_text_len = 280 - meta_len
                
                if len(clean_text) > max_text_len:
                    display_text = clean_text[:max_text_len - 3] + "..."
                else:
                    display_text = clean_text
                
                default_tweet = f"{prefix} ({date})\n\n{display_text}\n\n👉 {link}{hashtag}"
                
                # Create a unique ID for selection
                unique_id = get_hash(f"{date}-{update_type}-{content_text[:50]}")
                
                updates.append({
                    'id': unique_id,
                    'date': date,
                    'type': update_type,
                    'content_html': content_html,
                    'content_text': clean_text,
                    'link': link,
                    'default_tweet': default_tweet
                })
            
            # Iterate over children of soup
            for element in soup.contents:
                if element.name == 'h3':
                    # Save the previous update if it exists
                    if current_content_elements:
                        add_update(current_type, current_content_elements)
                        current_content_elements = []
                    current_type = element.get_text().strip()
                elif element.name is not None:
                    current_content_elements.append(element)
                    
            # Save the last update for this entry
            if current_content_elements:
                add_update(current_type, current_content_elements)
        
        return updates, None
    except Exception as e:
        return None, str(e)

@app.route('/')
def home():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is valid and refresh is not forced
    if (not force_refresh and 
        feed_cache['data'] is not None and 
        (current_time - feed_cache['timestamp']) < CACHE_DURATION_SEC):
        return jsonify({
            'success': True,
            'cached': True,
            'timestamp': feed_cache['timestamp'],
            'data': feed_cache['data']
        })
    
    # Fetch and parse
    updates, error = parse_release_notes()
    
    if error:
        # If fetch fails but we have cached data, return cache with warning
        if feed_cache['data'] is not None:
            return jsonify({
                'success': True,
                'cached': True,
                'warning': f"Failed to refresh feed: {error}. Returning cached version.",
                'timestamp': feed_cache['timestamp'],
                'data': feed_cache['data']
            })
        return jsonify({
            'success': False,
            'error': f"Failed to fetch release notes: {error}"
        }), 500
        
    # Update cache
    feed_cache['timestamp'] = current_time
    feed_cache['data'] = updates
    
    return jsonify({
        'success': True,
        'cached': False,
        'timestamp': current_time,
        'data': updates
    })

if __name__ == '__main__':
    # Run server on port 5000
    app.run(debug=True, port=5000)
