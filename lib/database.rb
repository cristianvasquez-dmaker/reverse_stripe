# frozen_string_literal: true

require "sequel"
require "json"

# Database setup
DB = Sequel.connect("sqlite://requests.db")

# Create requests table if it doesn't exist
DB.create_table? :requests do
  primary_key :id
  String :http_method, null: false  # Renamed from 'method' to avoid Ruby reserved word
  String :path, null: false
  String :query_string
  Text :headers                # JSON serialized
  Text :body
  Integer :response_status
  Text :response_headers       # JSON serialized
  Text :response_body
  DateTime :created_at, default: Sequel::CURRENT_TIMESTAMP
end

# Request model
class Request < Sequel::Model(:requests)
  # Serialize headers to/from JSON
  def headers_hash
    headers ? JSON.parse(headers) : {}
  rescue JSON::ParserError
    {}
  end

  def headers_hash=(hash)
    self.headers = hash.to_json
  end

  def response_headers_hash
    response_headers ? JSON.parse(response_headers) : {}
  rescue JSON::ParserError
    {}
  end

  def response_headers_hash=(hash)
    self.response_headers = hash.to_json
  end

  # Full URL path with query string
  def full_path
    query_string && !query_string.empty? ? "#{path}?#{query_string}" : path
  end

  # Convert to hash for JSON API
  def to_api_hash(include_body: false)
    hash = {
      id: id,
      method: http_method,  # Return as 'method' for API compatibility
      path: path,
      query_string: query_string,
      full_path: descriptive_path(full_path, body),
      response_status: response_status,
      created_at: created_at&.iso8601
    }

    if include_body
      hash[:headers] = headers_hash
      hash[:body] = body
      hash[:response_headers] = response_headers_hash
      hash[:response_body] = response_body
    end

    hash
  end

  def descriptive_path(path, body)
   return path if body.nil? || body == ''
   "#{path} [#{JSON.parse(body)["type"]}]" 
  rescue
   path
  end

  # Create a request record from a Rack request
  def self.create_from_rack(rack_request)
    # Extract headers (Rack prefixes HTTP headers with HTTP_)
    headers = {}
    rack_request.env.each do |key, value|
      if key.start_with?("HTTP_")
        # Convert HTTP_CONTENT_TYPE to Content-Type
        header_name = key[5..].split("_").map(&:capitalize).join("-")
        headers[header_name] = value
      elsif %w[CONTENT_TYPE CONTENT_LENGTH].include?(key) && value && !value.empty?
        header_name = key.split("_").map(&:capitalize).join("-")
        headers[header_name] = value
      end
    end

    # Read body - we don't need rewind since we're not reusing the stream
    body = rack_request.body.read

    create(
      http_method: rack_request.request_method,
      path: rack_request.path_info,
      query_string: rack_request.query_string,
      headers: headers.to_json,
      body: body,
      created_at: Time.now
    )
  end
end
