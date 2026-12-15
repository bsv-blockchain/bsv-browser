Pod::Spec.new do |s|
  s.name           = 'SecureSurface'
  s.version        = '1.0.0'
  s.summary        = 'Sensitive clipboard writes for BSV Browser'
  s.description    = 'Copies secrets to the pasteboard as local-only items that expire, so they never reach Universal Clipboard and do not linger.'
  s.author         = 'BSV Association'
  s.homepage       = 'https://github.com/bsv-blockchain/bsv-browser'
  s.license        = 'Apache-2.0'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,swift}'
  s.swift_version  = '5.9'
end
