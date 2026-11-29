(function () {
	var btn = document.querySelector('.nav-toggle');
	var nav = document.getElementById('main-nav');
	if (btn && nav) {
		btn.addEventListener('click', function () {
			var open = nav.classList.toggle('is-open');
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
		});
	}

	function closeAllModals() {
		document.querySelectorAll('.film-modal:not([hidden])').forEach(function (m) {
			m.hidden = true;
		});
		document.body.style.overflow = '';
	}

	document.addEventListener('click', function (e) {
		var openBtn = e.target.closest('[data-film-modal-open]');
		if (openBtn) {
			e.preventDefault();
			var modal = document.getElementById(openBtn.getAttribute('data-film-modal-open'));
			if (modal) {
				modal.hidden = false;
				document.body.style.overflow = 'hidden';
			}
			return;
		}
		if (e.target.closest('[data-film-modal-close]') || e.target.classList.contains('film-modal')) {
			closeAllModals();
		}
	});

	document.addEventListener('keydown', function (e) {
		if (e.key === 'Escape') {
			closeAllModals();
		}
	});
})();
