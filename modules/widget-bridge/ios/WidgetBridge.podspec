Pod::Spec.new do |s|
  s.name           = 'WidgetBridge'
  s.version        = '1.0.0'
  s.summary        = 'Home-screen widget snapshot for BSV Browser'
  s.description    = 'Writes the widget snapshot to the App Group and asks WidgetKit to redraw.'
  s.author         = 'BSV Association'
  s.homepage       = 'https://github.com/bsv-blockchain/bsv-browser'
  s.license        = 'Apache-2.0'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,swift}'
  s.swift_version  = '5.9'
  s.frameworks     = 'WidgetKit'
end
