 // Wait for the DOM to be ready

    document.addEventListener("DOMContentLoaded", function(event) { 

      // Setup the Plyr player

      const player = new Plyr('#player');

      // Function to get URL parameters

      function getParameterByName(name, url = window.location.href) {

        name = name.replace(/[\[\]]/g, '\\$&');

        const regex = new RegExp('[?&]' + name + '(=([^&#]*)|&|#|$)');

        const results = regex.exec(url);

        if (!results) return null;

        if (!results[2]) return '';

        return decodeURIComponent(results[2].replace(/\+/g, ' '));

      }

      // Get video URL from query parameters

      const videoUrl = getParameterByName('video');

      if (videoUrl) {

        // Update Plyr sources

        player.source = {

          type: 'video',

          sources: [

            {

              src: videoUrl,

              type: 'video/mp4',

            },

            {

              src: videoUrl.replace('.mp4', '.mkv'),

              type: 'video/x-matroska',

            },

            // Add more source types here as needed

          ],

        };

        // Skip back button click handler

        document.getElementById('skipBackButton').addEventListener('click', function () {

          player.currentTime = Math.max(player.currentTime - 10, 0);

        });

        // Skip forward button click handler

        document.getElementById('skipForwardButton').addEventListener('click', function () {

          player.currentTime = Math.min(player.currentTime + 10, player.duration);

        });

        // MX Player button click handler

        document.getElementById('mxPlayerButton').addEventListener('click', function () {

          const mxPlayerUrl = `intent:${videoUrl}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent('Video Title')};end`;

          window.open(mxPlayerUrl, '_blank');

        });

        // Download button click handler

        document.getElementById('downloadButton').addEventListener('click', function () {

          const fileName = videoUrl.substring(videoUrl.lastIndexOf('/') + 1);

          this.href = videoUrl;

          this.setAttribute('download', fileName);

        });

        // Share button click handler

        document.getElementById('shareButton').addEventListener('click', function () {

          const urlInput = document.createElement('textarea');

          urlInput.value = window.location.href;

          document.body.appendChild(urlInput);

          urlInput.select();

          document.execCommand('copy');

          document.body.removeChild(urlInput);

          alert('Copied the video URL to clipboard!');

        });

      } else {

        alert('No video URL provided in the query string. Please provide a video URL as a query parameter "video".');

      }

    });