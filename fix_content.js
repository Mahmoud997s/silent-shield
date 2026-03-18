const fs = require('fs');
let code = fs.readFileSync('src/content.ts', 'utf8');

// function signatures
code = code.replace(/function stealthCollapse\(el\)/g, "function stealthCollapse(el: any)");
code = code.replace(/function isBaitElement\(el\)/g, "function isBaitElement(el: any)");
code = code.replace(/function updateCounter\(category, detail\)/g, "function updateCounter(category?: string, detail?: string)");
code = code.replace(/function checkEnabled\(callback\)/g, "function checkEnabled(callback: (enabled: boolean) => void)");

// Mutation observer
code = code.replace(/for \(const node of mutation\.addedNodes\) \{/g, "for (let i=0; i<mutation.addedNodes.length; i++) { const node = mutation.addedNodes[i];");

// URL substring
code = code.replace(/\(url \|\| ''\)\.substring/g, "(url || '').toString().substring");

// Create element target
code = code.replace(/el\.addEventListener\('click', function\(e\) \{/g, "el.addEventListener('click', function(this: HTMLAnchorElement, e: Event) {");
code = code.replace(/document\.addEventListener\('click', function \(e\) \{/g, "document.addEventListener('click', function (e: any) {");
code = code.replace(/const blockMouseEvents = \(e\) => \{/g, "const blockMouseEvents = (e: any) => {");

// querySelectorAll loops cast to HTMLElement/HTMLAnchorElement
code = code.replace(/document\.querySelectorAll\('a\[target="_blank"\]'\)\.forEach\(a => \{/g, "document.querySelectorAll('a[target=\"_blank\"]').forEach((a: any) => {");
code = code.replace(/document\.querySelectorAll\('body > a\[target="_blank"\]'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('body > a[target=\"_blank\"]').forEach((el: any) => {");
code = code.replace(/document\.querySelectorAll\('a, div, span'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('a, div, span').forEach((el: any) => {");
code = code.replace(/document\.querySelectorAll\('div, section'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('div, section').forEach((el: any) => {");
code = code.replace(/document\.querySelectorAll\('iframe'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('iframe').forEach((el: any) => {");
code = code.replace(/document\.querySelectorAll\('div, section, aside, dialog, iframe'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('div, section, aside, dialog, iframe').forEach((el: any) => {");
code = code.replace(/skipButtons\.forEach\(\(btn\) => \{/g, "skipButtons.forEach((btn: any) => {");
code = code.replace(/document\.querySelectorAll\(ytAdSelectors\.join\(\',\´\)\)\.forEach\(stealthCollapse\);/g, "document.querySelectorAll(ytAdSelectors.join(',')).forEach(stealthCollapse as any);");
code = code.replace(/document\.querySelectorAll\('body > a\[target="_blank"\]'\)\.forEach\(\(el\) => \{/g, "document.querySelectorAll('body > a[target=\"_blank\"]').forEach((el: any) => {");
code = code.replace(/\.forEach\(\(el\) => \{/g, ".forEach((el: any) => {"); // Catchall for remaining
code = code.replace(/document\.querySelectorAll\(selector\)\.forEach\(stealthCollapse\);/g, "document.querySelectorAll(selector).forEach(stealthCollapse as any);");
code = code.replace(/document\.querySelectorAll\(egySelector\)\.forEach\(stealthCollapse\);/g, "document.querySelectorAll(egySelector).forEach(stealthCollapse as any);");
code = code.replace(/document\.querySelectorAll\(ytAdSelectors\.join\(','\)\)\.forEach\(stealthCollapse\);/g, "document.querySelectorAll(ytAdSelectors.join(',')).forEach(stealthCollapse as any);");

// window.open override signature issue
code = code.replace(/window\.open = function \(url, name, features\) \{/g, "window.open = function (url?: string | URL, name?: string, features?: string) {");

// Document create element signature
code = code.replace(/document\.createElement = function\(tagName, options\) \{/g, "document.createElement = function(tagName: any, options?: any): any {");

// Video elements
code = code.replace(/const video = document\.querySelector\('video\.html5-main-video, video'\);/g, "const video = document.querySelector('video.html5-main-video, video') as HTMLVideoElement;");
code = code.replace(/const video = document\.querySelector\('video'\);/g, "const video = document.querySelector('video') as HTMLVideoElement;");

fs.writeFileSync('src/content.ts', code, 'utf8');
console.log('content.ts patched');
