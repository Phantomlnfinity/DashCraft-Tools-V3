const extensionVersion = "3.2.0\n8\n";
let game;

String.prototype.insert = function(index, string) {
	return this.slice(0, index) + string + this.slice(index);
};

async function loadGame() {
	// fetch script
	await new Promise(resolve => addEventListener('DOMContentLoaded', resolve));
	const scriptUrl = document.querySelector("script").src;
	const scriptResponse = await fetch(scriptUrl);
	let scriptText = await scriptResponse.text();
	console.log(scriptText);

	// get message function
	const messageFunction = scriptText.match(/function (\w+)\(\w+,\w+\)\{let \w+=\w+\+\+;/)[1];

	// fix asset urls
	scriptText = scriptText.replaceAll('import.meta.url', JSON.stringify(scriptUrl));

	// use gridSize variable instead of hardcoded 15
	scriptText = scriptText.replaceAll('/15)*15+0', '/gridSize)*gridSize+0'); // modify grid size x, z
	scriptText = scriptText.replace(/(\+!![^-]*-\+!![^)]*)/, '($1)*gridSize/15'); // modify grid size y
	scriptText = scriptText.replaceAll(/Math\.trunc\(([^.])*\.([xyz])\/15\)/g, '($1.$2/15).toFixed(2)'); // add decimals to position display
	scriptText = scriptText.replace(/children:\[`Level `,([^]]*)\]/, 'children:[`Level `,$1.toFixed(2)]'); // replace level children with grid size

	// use rotationAngle variable instead of hardcoded 90
	scriptText = scriptText.replaceAll(/(\w+)\.yaw=(\w+)\(\w+\.yaw-90\)/g, '$1.yaw=$2($1.yaw-rotationAngle)')
		.replace(/X: [^(]+\((\w+)[^Y]+Y: [^Z]+Z: [^}]+}/, '\$&   R: ${($1.yaw)}') // add rotation to display


	// add E to rotate counterclockwise
	scriptText = scriptText.replace(/else if\((\w+)\.keysDown.has\(`KeyR`\)[^=]+=[^=]+=(\w+)[^=]+=(\w+)[^M]+Modified\(\)\)\}/, `
		else if ($1.keysDown.has('KeyE')) {
			$2.yaw = $3($2.yaw + rotationAngle);
			this.checkCursorCollisions();
			Object.assign(this.editInitial, {
				x: $2.x,
				z: $2.z,
				yaw: $2.yaw,
			});
			this.context.markModified();
		}
		else if ($1.keysDown.has('KeyR')) {
			$2.yaw = $3($2.yaw - rotationAngle);
			this.checkCursorCollisions();
			Object.assign(this.editInitial, {
				x: $2.x,
				z: $2.z,
				yaw: $2.yaw,
			})
			this.context.markModified();	
		}
	`) // add while selecting
	scriptText = scriptText.replace(
		/(let \w+=(\w+)\.keysDown\.has\(`KeyR`\))(;\w+&&\(\w+\.yaw=\w+\(\w+.yaw)-(\w+)\)\);/, 
		'$1||$2.keysDown.has(`KeyE`)$3+($2.keysDown.has(`KeyE`)?$4:-$4)));'
	) // add while placing

	// define gridSize and addGridSize function
	scriptText += '\nlet gridSize = 15;';
	scriptText += '\nfunction addGridSize(change) { let values = [1, 3, 5, 15, 30]; gridSize = values[Math.min(Math.max(values.indexOf(gridSize) + change, 0), values.length - 1)]; document.querySelector(".grid-size").textContent = gridSize; }';

	// define rotation angle and addRotationAngle function
	scriptText += '\nlet rotationAngle = 90;';
	scriptText += '\nfunction addRotationAngle(change) {  let values = [1, 2, 3, 5, 6, 9, 10, 15, 18, 30, 45, 90, 180]; rotationAngle = values[Math.min(Math.max(values.indexOf(rotationAngle) + change, 0), values.length - 1)]; document.querySelector(".rotation-angle").textContent = rotationAngle; }';

	// find editor menu
	const lapStart = scriptText.slice(0, scriptText.indexOf(',{info:`A track with laps should only have a Start and not a Finish.`,')).lastIndexOf(',') - 2;
	const lapEnd = scriptText.indexOf('children:`+`') + 20;
	let lapInput = scriptText.slice(lapStart, lapEnd);

	// add grid size option to menu
	gridSizeInput = lapInput
		.replace('laps-count', 'laps-count grid-size') // add grid size class
		.replace('A track with laps should only have a Start and not a Finish.', 'Change grid size.') // replace info
		.replace('children:`LAPS`', 'children:`GRID SIZE`') // replace label
		.replaceAll(/[^.]\.addLaps\(/g, 'addGridSize(') // replace function name
		.replace('children:i===1?`no laps`:i', 'children:gridSize') // switch value
	scriptText = scriptText.insert(lapEnd, gridSizeInput); // insert grid option

	// add rotation size option to menu
	rotationAngleInput = lapInput
		.replace('laps-count', 'laps-count rotation-angle') // add rotation size class
		.replace('A track with laps should only have a Start and not a Finish.', 'Change rotation angle.') // replace info
		.replace('children:`LAPS`', 'children:`ROTATION ANGLE`') // replace label
		.replaceAll(/[^.]\.addLaps\(/g, 'addRotationAngle(') // replace function name
		.replace('children:i===1?`no laps`:i', 'children:rotationAngle'); // switch value
	scriptText = scriptText.insert(lapEnd, rotationAngleInput); // insert rotation size option


	// find sign in and refresh function
	const signInFunction = scriptText.match(/function (\w+)\(\w+\)\{\w+\(\w+\.token\)/)[1];
	const refreshAccountFunction = "s";

	// store tokens
	scriptText += '\nlet accounts = [];';
	// account loading function
	scriptText += 
	`async function loadAccounts() {
		let tokens = JSON.parse(localStorage.getItem('tokens'));
		let fetches = [];
		for (let i = 0; i < tokens.length; i++) {
			let token = tokens[i];
			fetches.push(fetch('https://api.dashcraft.io/account', {headers: {Authorization: token}})
				.then(response => response.json())
				.then(json => {return {token, id: json._id, name: json.username}})
			);
		}
		accounts = (await Promise.all(fetches))
			.filter((account, i) => !(accounts.slice(0,i).some(a => a.id === account.id)));
		localStorage.setItem('tokens', JSON.stringify(accounts.map(account => account.token)));
	}
	loadAccounts();
	`;
	// store new token
	scriptText = scriptText.replace(/localStorage\.setItem\(`token`,(\w+)\)/, 
		`(localStorage.setItem(\`token\`,$1),
		localStorage.setItem(\`tokens\`,JSON.stringify(
			[...new Set(
				JSON.parse(
					localStorage.getItem(\`tokens\`) ?? "[]"
				).concat([$1])
			)]
		)), loadAccounts())`);
	
	// add sign in ui
	const location = scriptText.indexOf('`ACCOUNT`}),') + 12;
	const idk = scriptText.slice(location).match(/\(0,[\w.]+\)/);
	const menuButtonFunction = scriptText.match(/function (\w+)\(\{icon:\w+,label:\w+,onClick:\w+/)[1];
	const iconFunction = scriptText.match(/(\w+)\(`0 0 24 24`/)[1];
	const pasteIcon = '<path d="M9.5 2C8.67157 2 8 2.67157 8 3.5V4.5C8 5.32843 8.67157 6 9.5 6H14.5C15.3284 6 16 5.32843 16 4.5V3.5C16 2.67157 15.3284 2 14.5 2H9.5Z" fill="#1C274C"></path> <path fill-rule="evenodd" clip-rule="evenodd" d="M6.5 4.03662C5.24209 4.10719 4.44798 4.30764 3.87868 4.87694C3 5.75562 3 7.16983 3 9.99826V15.9983C3 18.8267 3 20.2409 3.87868 21.1196C4.75736 21.9983 6.17157 21.9983 9 21.9983H15C17.8284 21.9983 19.2426 21.9983 20.1213 21.1196C21 20.2409 21 18.8267 21 15.9983V9.99826C21 7.16983 21 5.75562 20.1213 4.87694C19.552 4.30764 18.7579 4.10719 17.5 4.03662V4.5C17.5 6.15685 16.1569 7.5 14.5 7.5H9.5C7.84315 7.5 6.5 6.15685 6.5 4.5V4.03662ZM7 13.75C6.58579 13.75 6.25 14.0858 6.25 14.5C6.25 14.9142 6.58579 15.25 7 15.25H15C15.4142 15.25 15.75 14.9142 15.75 14.5C15.75 14.0858 15.4142 13.75 15 13.75H7ZM7 17.25C6.58579 17.25 6.25 17.5858 6.25 18C6.25 18.4142 6.58579 18.75 7 18.75H12.5C12.9142 18.75 13.25 18.4142 13.25 18C13.25 17.5858 12.9142 17.25 12.5 17.25H7Z" fill="#1C274C"></path>'
	const copyIcon = '<path d="M320 448v40c0 13.255-10.745 24-24 24H24c-13.255 0-24-10.745-24-24V120c0-13.255 10.745-24 24-24h72v296c0 30.879 25.121 56 56 56h168zm0-344V0H152c-13.255 0-24 10.745-24 24v368c0 13.255 10.745 24 24 24h272c13.255 0 24-10.745 24-24V128H344c-13.2 0-24-10.8-24-24zm120.971-31.029L375.029 7.029A24 24 0 0 0 358.059 0H352v96h96v-6.059a24 24 0 0 0-7.029-16.97z"></path>';
	const trashIcon = '<path d="M2.5 1a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1H3v9a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V4h.5a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1H10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1H2.5zm3 4a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-1 0v-7a.5.5 0 0 1 .5-.5zM8 5a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-1 0v-7A.5.5 0 0 1 8 5zm3 .5v7a.5.5 0 0 1-1 0v-7a.5.5 0 0 1 1 0z"></path>'
	scriptText = scriptText.insert(location, 
		`${idk[0]}('div',{className:'username-row',children:[
			${idk[0]}('select',{
				className:'dropdown',
				value: localStorage.getItem('token'),
				children: accounts.map(account => ${idk[0]}('option',{value:account.token,children:account.name})),
				onChange: (change) => {${signInFunction}({token: change.target.value}); ${refreshAccountFunction}() },
			}),
			${idk[0]}(${menuButtonFunction},{
				icon: ${iconFunction}('-1 -1 18 18', '${trashIcon}'),
				label: 'remove',
				onClick: async () => {
					localStorage.setItem('tokens', JSON.stringify(
						JSON.parse(localStorage.getItem('tokens') ?? "[]").filter(token => token !== localStorage.getItem('token'))
					));
					accounts = accounts.filter(account => account.token !== localStorage.getItem('token'));
					if (accounts.length > 0) {
						localStorage.setItem('token', accounts[0].token);
					} else {
						localStorage.removeItem('token');
					}
					localStorage.setItem('tokens', JSON.stringify(accounts.map(account => account.token)));	

					${refreshAccountFunction}();
				},
				
			}),
			${idk[0]}(${menuButtonFunction},{
				icon: ${iconFunction}('-64 -32 576 576', '${copyIcon}'),
				label: 'copy',
				onClick: () => navigator.clipboard.writeText(localStorage.getItem('token')),
			}),
			${idk[0]}(${menuButtonFunction},{
				icon: ${iconFunction}('0 0 24 24', '${pasteIcon}'),
				label: 'paste',
				onClick: async () => {
					const clipboard = await navigator.clipboard.readText();
					let tokens = clipboard.match(/\\w{36}\\.\\w{91}\\.[\\w\\-]{43}/g)?.filter(token => !accounts.some(account => account.token === token)) ?? [];
					const newAccounts = (await Promise.all(
						tokens.map(token => 
							fetch('https://api.dashcraft.io/account', {headers: {Authorization: 'Bearer ' + token}})
								.then(response => response.json())
								.catch(() => null)
								.then(account => account ? {token, name: account.name} : null)
						)
					)).filter(account => account);
					if (newAccounts.length === 0) {
						${messageFunction}('error', 'No valid token found in clipboard.');
						return;
					}
					accounts.push(...newAccounts);
					localStorage.setItem('tokens', JSON.stringify(
						[...new Set([...JSON.parse(localStorage.getItem('tokens') ?? "[]"), ...tokens])]
					));

					${signInFunction}({token: newAccounts[0].token});
					${refreshAccountFunction}();
				},
			}),
			
		]}),`);

	// add paste track button
	const createButtonMatch = scriptText.match(
		/right:\(0,([A-Za-z_$][\w$]*)\.jsxs\)\(`button`,\{className:`menu-button`,onClick:([A-Za-z_$][\w$]*),children:\[\(0,\1\.jsx\)\(([A-Za-z_$][\w$]*),\{src:([A-Za-z_$][\w$]*),className:`menu-button-icon`\}\),`CREATE`\]\}\),/
	);
	const [, jsxsParent, createOnClick, iconComponent, createIcon] = createButtonMatch;
	
	scriptText = scriptText.replace(
		createButtonMatch[0],
		`right:(0,${jsxsParent}.jsxs)(\`div\`,{className:\`menu-button-group\`,style:{display:\`flex\`,gap:\`8px\`},children:[
			(0,${jsxsParent}.jsxs)(\`button\`,{className:\`menu-button\`,onClick:${createOnClick},children:[(0,${jsxsParent}.jsx)(${iconComponent},{src:${createIcon},className:\`menu-button-icon\`}),\`CREATE\`]}),
			(0,${jsxsParent}.jsxs)(\`button\`,{className:\`menu-button\`,onClick:async(event)=>{
				const button = event.currentTarget;
				const originalChildren = button.innerHTML;
				button.disabled = true;
				button.innerHTML = '<span class="spinner small"></span>PASTE';
				try {
					const clipboard = await navigator.clipboard.readText();
					const id = clipboard.match(/\\b([0-9a-f]{24})\\b/)?.[0];
					let json;
					try {
						json = JSON.parse(clipboard);
						if (isArray(json)) json = {
							"name": "",
							"trackPieces": json,
							"computedLinkedCheckpoints": [],
							"screenshotCamera": {
								"position": {
									"x": 0,
									"y": 80,
									"z": 500
								},
								"yaw": 0,
								"pitch": 0
							},
							"isPublic": false,
							"shared": false,
							"lapsCount": 0,
							"editorVersion": 2,
							"environmentId": 0,
							"daytimeId": 0,
							"drivingVersion": 2
						};
					} catch {}

					if (!json && id) {
						json = await fetch('https://cdn.dashcraft.io/v2/prod/track/' + id + '.json')
							.then(response => response.json())
							.catch(() => null);
					}
					if (!json) ${messageFunction}('error', 'No valid link or JSON found in clipboard.');
					else {
						json.name ??= "";
						json.trackPieces ??= [];
						json.computedLinkedCheckpoints ??= [];
						json.screenshotCamera ??= {position: {x: 0, y: 80, z: 500}, yaw: 0, pitch: 0};
						json.shared ??= false;
						json.isPublic = false;
						json.shared = true; // no downside to sharing
						json.lapsCount ??= 0;
						json.editorVersion = 2;
						json.environmentId ??= 0;
						json.daytimeId ??= 1;
						json.drivingVersion = 2;

						await fetch('https://api.dashcraft.io/tracks', {
							method: "POST",
							headers: {
								'Authorization': 'Bearer ' + localStorage.getItem('token'),
								'Content-Type': 'application/json'
							},
							body: JSON.stringify(json)
						})
							.then(() => e.reload())
							.catch((e) => ${messageFunction}('error', 'Error when creating track: ' + e));
					}
				} finally {
					button.disabled = false;
					button.innerHTML = originalChildren;
				}
			},children:[(0,${jsxsParent}.jsx)(${iconComponent},{src:${createIcon},className:\`menu-button-icon\`}),\`PASTE\`]})
		]}),`
	);

	// function exports
	scriptText += `const message = ${messageFunction};`;
	scriptText += 'export {message, accounts};';
	

	console.log(scriptText);

	// inject modified script
	let scriptElement = document.createElement('script');
	scriptElement.type = 'module';
	document.head.appendChild(scriptElement);
	scriptElement.src = URL.createObjectURL(
    	new Blob([scriptText], { type: 'text/javascript' })
	);

	// import functions from game
	game = await import(scriptElement.src);


	// check if game has updated
	fetch("https://dashcraft.io/version.txt?t=" + Date.now())
		.then(response => response.text())
		.then(version => {
			let [main, sub] = version.split('\n');
			if (version !== extensionVersion) {
				game.message('error', `DashCraft Tools has not been updated for version ${main} (${sub}), so some mods may not work correctly.`);
			} else {
				game.message('success', `DashCraft Tools loaded.`);
			}
		});
}
loadGame();