import os
import time
import requests
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION_SEC = 300  # Cache for 5 minutes

# In-memory cache
feed_cache = {
    "data": None,
    "last_fetched": 0
}

class FeedHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.current_tag = None
        self.items = []
        self.current_item = None
        self.text_accumulator = []

    def handle_starttag(self, tag, attrs):
        self.current_tag = tag
        if tag == 'h3':
            if self.current_item:
                self.current_item['content'] = "".join(self.text_accumulator).strip()
                self.items.append(self.current_item)
            self.current_item = {'type': '', 'content': ''}
            self.text_accumulator = []
        elif self.current_item is not None:
            attr_str = "".join([f' {k}="{v}"' for k, v in attrs])
            self.text_accumulator.append(f"<{tag}{attr_str}>")

    def handle_endtag(self, tag):
        if tag == 'h3' and self.current_item:
            self.current_item['type'] = "".join(self.text_accumulator).strip()
            self.text_accumulator = []
        elif self.current_item is not None:
            self.text_accumulator.append(f"</{tag}>")
        self.current_tag = None

    def handle_data(self, data):
        if self.current_item is not None:
            self.text_accumulator.append(data)

    def close(self):
        if self.current_item:
            self.current_item['content'] = "".join(self.text_accumulator).strip()
            self.items.append(self.current_item)
        super().close()

def parse_xml_feed(xml_data):
    try:
        root = ET.fromstring(xml_data)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        entries = root.findall("atom:entry", ns)
        
        parsed_updates = []
        for index, entry in enumerate(entries):
            date_str = entry.find("atom:title", ns).text
            updated_str = entry.find("atom:updated", ns).text
            
            link_el = entry.find("atom:link", ns)
            link_str = link_el.attrib.get("href") if link_el is not None else ""
            
            content_el = entry.find("atom:content", ns)
            
            if content_el is not None and content_el.text:
                parser = FeedHTMLParser()
                parser.feed(content_el.text)
                parser.close()
                
                # If no h3 (updates) was found but there is content, treat it as a single general update
                if not parser.items and content_el.text.strip():
                    parsed_updates.append({
                        'id': f"upd-{index}-0",
                        'date': date_str,
                        'updated': updated_str,
                        'link': link_str,
                        'type': 'General',
                        'content': content_el.text.strip()
                    })
                else:
                    for item_idx, item in enumerate(parser.items):
                        parsed_updates.append({
                            'id': f"upd-{index}-{item_idx}",
                            'date': date_str,
                            'updated': updated_str,
                            'link': link_str,
                            'type': item['type'].strip(),
                            'content': item['content'].strip()
                        })
        return parsed_updates
    except Exception as e:
        print(f"Error parsing XML feed: {e}")
        return []

def get_release_notes(force_refresh=False):
    now = time.time()
    
    # Check cache
    if not force_refresh and feed_cache["data"] is not None:
        if now - feed_cache["last_fetched"] < CACHE_DURATION_SEC:
            return feed_cache["data"], feed_cache["last_fetched"], False

    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=10)
        response.raise_for_status()
        
        updates = parse_xml_feed(response.content)
        
        if updates:
            feed_cache["data"] = updates
            feed_cache["last_fetched"] = now
            return updates, now, True
        elif feed_cache["data"] is not None:
            # Fallback to cache if feed is currently empty/invalid
            return feed_cache["data"], feed_cache["last_fetched"], False
        else:
            return [], 0, False
    except Exception as e:
        print(f"Error fetching release notes: {e}")
        if feed_cache["data"] is not None:
            return feed_cache["data"], feed_cache["last_fetched"], False
        return [], 0, False

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    updates, last_fetched, fetched_new = get_release_notes(force_refresh)
    
    return jsonify({
        'success': len(updates) > 0,
        'updates': updates,
        'count': len(updates),
        'lastFetched': int(last_fetched),
        'fetchedNew': fetched_new
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
