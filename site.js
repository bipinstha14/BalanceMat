(function(){
var drops=document.querySelectorAll('.sm-drop'),links=document.querySelector('.sm-links'),burger=document.querySelector('.sm-burger');
function close(except){drops.forEach(function(d){if(d!==except)d.classList.remove('open')})}
drops.forEach(function(d){d.querySelector('button').addEventListener('click',function(e){e.stopPropagation();close(d);d.classList.toggle('open')})});
burger.addEventListener('click',function(e){e.stopPropagation();burger.setAttribute('aria-expanded',links.classList.toggle('open'))});
document.addEventListener('click',function(){close()});
})();